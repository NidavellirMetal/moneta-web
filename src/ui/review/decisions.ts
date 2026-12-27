import type { ReviewActions, ConfirmResult } from "../../api/review.ts";
import { movedCard, storeEdits } from "../../api/review.ts";
import { isFailure, type Failure } from "../../api/outcome.ts";
import type { AttestationSummary } from "../../domain/attestation.ts";
import { chosenCards, groupIds, type ReviewCard } from "../../domain/review.ts";
import type { Listed } from "../../domain/reviewQueue.ts";
import type { Action } from "../remote.ts";
import type { Queue } from "./useQueue.ts";

/** What a decision on the list on screen needs. */
export interface Desk {
  readonly actions: ReviewActions;
  readonly queue: Queue;
  readonly list: Listed;
  readonly writing: Action;
  readonly setUnsaved: (value: boolean) => void;
  readonly setChanged: (value: boolean) => void;
}

/** Take decided rows out of the queue, wherever the person has moved to. */
function drop(desk: Desk, ids: readonly string[]): void {
  desk.queue.apply({ type: "leave", ids });
  desk.setChanged(false);
}

/** A proposal the engine now holds replaces the draft and the stored row. */
function keep(desk: Desk, card: ReviewCard): void {
  desk.queue.apply({ type: "keep", card });
}

/**
 * The only way to confirm: save every edited row first, so the engine registers
 * what is on the screen. A refused save stops with its message.
 */
function saveThenConfirm(
  desk: Desk,
  rows: readonly ReviewCard[],
  steps: {
    readonly confirm: (ready: readonly ReviewCard[]) => Promise<ConfirmResult>;
    readonly done: () => void;
    readonly refused: (ready: readonly ReviewCard[], failure: Failure) => void;
    readonly unsaved?: () => void;
  },
): void {
  let ready: readonly ReviewCard[] | null = null;
  desk.setUnsaved(false);
  desk.writing.run(
    async () => {
      const saved = await storeEdits(desk.actions.save, rows, desk.list.stored, (card) => { keep(desk, card); });
      if (isFailure(saved)) {
        return saved;
      }
      ready = saved;
      return steps.confirm(saved);
    },
    steps.done,
    (failure) => {
      if (ready === null) {
        desk.setUnsaved(true);
        steps.unsaved?.();
        return;
      }
      steps.refused(ready, failure);
    },
  );
}

/** Confirm one card. The engine registers the rest of its group with it. */
export function confirmOne(desk: Desk, card: ReviewCard, after: (txnIds: readonly string[]) => void): void {
  const ids = groupIds(desk.list.cards, card.id);
  const head = (ready: readonly ReviewCard[]) => ready.find((item) => item.id === card.id) ?? card;
  const others = (ready: readonly ReviewCard[]) => card.groupId === null ? [] : ready.filter((item) => item.id !== card.id);
  let registered: readonly string[] = [];
  saveThenConfirm(desk, chosenCards(desk.list.cards, new Set(ids)), {
    confirm: async (ready) => {
      const answer = await desk.actions.confirm(head(ready), others(ready));
      if ("ok" in answer) {
        registered = answer.txnIds ?? [];
      }
      return answer;
    },
    done: () => {
      drop(desk, ids);
      after(registered);
    },
    refused: (ready, failure) => {
      reloadGroup(desk, failure);
      showMoved(desk, ready, head(ready), failure);
    },
  });
}

/** Set a whole group aside. `after` gets the ids, to offer the way back. */
export function putAside(desk: Desk, card: ReviewCard, reason: "duplicate" | "not_ours", after: (ids: readonly string[]) => void): void {
  const ids = groupIds(desk.list.cards, card.id);
  const { skip } = desk.actions;
  desk.writing.run(
    () => skip(ids, reason),
    () => {
      desk.setChanged(false);
      desk.queue.moved(ids, "aside");
      after(ids);
    },
    (failure) => { reloadGroup(desk, failure); },
  );
}

/** Return rows that were put aside, one request each. */
export function restore(
  actions: ReviewActions,
  queue: Queue,
  writing: Action,
  ids: readonly string[],
  after: () => void,
): void {
  writing.run(
    async () => {
      for (const id of ids) {
        const answer = await actions.reopen(id);
        if (isFailure(answer)) {
          return answer;
        }
      }
      return { ok: true as const };
    },
    () => {
      queue.moved(ids, "pending");
      after();
    },
  );
}

/** A group the engine holds differently is read again. */
function reloadGroup(desk: Desk, failure: Failure): void {
  if (failure.code === "group_incomplete") {
    desk.queue.reload();
  }
}

/** A moved hash replaces that row, or reads the queue again when none came back. */
function showMoved(desk: Desk, rows: readonly ReviewCard[], clicked: ReviewCard, failure: Failure): void {
  if (failure.code !== "proposal_changed") {
    return;
  }
  const next = movedCard(rows, failure, clicked);
  if (next === null) {
    desk.queue.reload();
    return;
  }
  keep(desk, next);
  desk.setChanged(true);
}

/** The refusals of a bulk confirm that end the dialog. */
const BULK_STALE = new Set(["attestation_mismatch", "proposal_changed", "group_incomplete"]);

/**
 * Confirm the selection. A row the engine names is replaced; a summary or an
 * unnamed row that moved reads the queue again.
 */
export function confirmSelection(
  desk: Desk,
  rows: readonly ReviewCard[],
  summary: AttestationSummary,
  end: { readonly close: () => void; readonly dismiss: () => void },
): void {
  saveThenConfirm(desk, rows, {
    confirm: (ready) => desk.actions.bulk(ready, summary),
    done: () => {
      drop(desk, rows.map((row) => row.id));
      end.close();
    },
    refused: (ready, failure) => { bulkRefused(desk, ready, failure, end.close); },
    unsaved: end.dismiss,
  });
}

function bulkRefused(desk: Desk, rows: readonly ReviewCard[], failure: Failure, close: () => void): void {
  if (!BULK_STALE.has(failure.code)) {
    return;
  }
  close();
  desk.setChanged(failure.code === "proposal_changed");
  const next = movedCard(rows, failure);
  if (next === null) {
    desk.queue.reload();
    return;
  }
  keep(desk, next);
}
