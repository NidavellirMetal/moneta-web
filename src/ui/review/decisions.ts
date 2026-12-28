import type { ReviewActions, ConfirmResult } from "../../api/review.ts";
import { movedCard, readRows, storeEdits } from "../../api/review.ts";
import { isFailure, type Failure } from "../../api/outcome.ts";
import type { AttestationSummary } from "../../domain/attestation.ts";
import { chosenCards, groupIds, sameDraft, sameParts, type ReviewCard } from "../../domain/review.ts";
import { changeOf, movedSince, type Change } from "../../domain/reviewMoved.ts";
import type { Listed } from "../../domain/reviewQueue.ts";
import type { Page } from "../usePages.ts";
import type { Action } from "../remote.ts";
import type { Queue } from "./useQueue.ts";

/** What a decision on the list on screen needs. */
export interface Desk {
  readonly actions: ReviewActions;
  readonly queue: Queue;
  readonly list: Listed;
  /** Read a page of the list on screen. */
  readonly read: (cursor: string | null) => Promise<Page<ReviewCard> | Failure>;
  readonly writing: Action;
  /** Reads that follow a refusal or come before a dialog, so they keep the message of `writing`. */
  readonly reading: Action;
  readonly setUnsaved: (value: boolean) => void;
  readonly setChanged: (change: Change | null) => void;
  /** Say that a line left because it is no longer pending. */
  readonly sayDecided: () => void;
}

/** What a second read found about the lines a person holds. */
export interface Moved {
  readonly changed: readonly string[];
  readonly gone: readonly string[];
}

/** Take decided rows out of the queue, wherever the person has moved to. */
function drop(desk: Desk, ids: readonly string[]): void {
  desk.queue.apply({ type: "leave", ids });
  desk.setChanged(null);
}

/**
 * The engine's new proposal replaces the stored row. Labels the person chose
 * stay on the screen, on the new hash, and are saved by the next confirm. A fee
 * that follows its purchase has no labels of its own to keep.
 */
function take(desk: Desk, next: ReviewCard, mine: ReviewCard | undefined): Change | null {
  const engine = desk.list.stored.find((item) => item.id === next.id);
  desk.queue.apply({ type: "keep", card: next });
  if (engine === undefined || mine === undefined) {
    return null;
  }
  const change = mine.followsId === undefined ? changeOf(engine, mine, next) : { before: mine, after: next, kept: false };
  if (change.kept) {
    desk.queue.apply({ type: "edit", card: { ...next, followsId: undefined, parts: mine.parts } });
  }
  return change;
}

/** Read the lines again, and replace or remove the ones that moved. */
export function refresh(desk: Desk, ids: readonly string[], after: (moved: Moved) => void): void {
  desk.reading.run(
    async () => {
      const rows = await readRows(desk.read, ids);
      return isFailure(rows) ? rows : { rows };
    },
    ({ rows }) => {
      const found = movedSince(desk.list.stored, rows, ids);
      for (const next of found.changed) {
        take(desk, next, desk.list.cards.find((item) => item.id === next.id));
      }
      if (found.gone.length > 0) {
        desk.queue.apply({ type: "leave", ids: found.gone });
      }
      after({ changed: found.changed.map((item) => item.id), gone: found.gone });
    },
  );
}

/**
 * The only way to confirm: save every edited row first, so the engine registers
 * what is on the screen. A refused save stops with its message. A fee that
 * came back with other parts than the screen showed stops too, for a second look.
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
      const saved = await storeEdits(desk.actions.save, rows, desk.list.stored, (card) => { desk.queue.apply({ type: "keep", card }); });
      if (isFailure(saved)) {
        return saved;
      }
      ready = saved;
      const other = differentOf(rows, saved);
      return other === null ? steps.confirm(saved) : { other };
    },
    (answer) => {
      if ("other" in answer) {
        desk.queue.apply({ type: "keep", card: answer.other.after });
        desk.setChanged(answer.other);
        steps.unsaved?.();
      } else {
        steps.done();
      }
    },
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

/** The first line that the engine holds with other parts than the screen shows. */
function differentOf(shown: readonly ReviewCard[], ready: readonly ReviewCard[]): Change | null {
  for (const [index, after] of ready.entries()) {
    const before = shown[index];
    if (before !== undefined && !sameParts(before, after)) {
      return { before, after, kept: false };
    }
  }
  return null;
}

/** Confirm one card. The engine registers the rest of its group with it. */
export function confirmOne(desk: Desk, card: ReviewCard, after: (txnIds: readonly string[]) => void): void {
  const ids = groupIds(desk.list.cards, card.id);
  const head = (ready: readonly ReviewCard[]) => ready.find((item) => item.id === card.id) ?? card;
  const others = (ready: readonly ReviewCard[]) => card.groupId === null ? [] : ready.filter((item) => item.id !== card.id);
  const shown = chosenCards(desk.list.cards, new Set(ids));
  let registered: readonly string[] = [];
  saveThenConfirm(desk, shown, {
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
      leaveDecided(desk, ids, failure);
      showMoved(desk, ready, shown, head(ready), failure);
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
      desk.setChanged(null);
      desk.queue.moved(ids, "aside");
      after(ids);
    },
    (failure) => {
      reloadGroup(desk, failure);
      leaveDecided(desk, ids, failure);
    },
  );
}

/**
 * Return rows that were put aside, one request each. The rows that came back
 * leave the list also when another one fails, so a second try asks for the rest
 * only. A conflict means that the row is not aside any more.
 */
export function restore(
  actions: ReviewActions,
  queue: Queue,
  writing: Action,
  ids: readonly string[],
  back: (ids: readonly string[]) => void,
  after: () => void,
): void {
  const moved: string[] = [];
  const settle = () => {
    if (moved.length > 0) {
      queue.moved(moved, "pending");
      back(moved);
    }
  };
  writing.run(
    async () => {
      for (const id of ids) {
        const answer = await actions.reopen(id);
        if (isFailure(answer) && answer.code !== "conflict") {
          return answer;
        }
        moved.push(id);
      }
      return { ok: true as const };
    },
    () => {
      settle();
      after();
    },
    settle,
  );
}

/** A group the engine holds differently is read again. */
function reloadGroup(desk: Desk, failure: Failure): void {
  if (failure.code === "group_incomplete") {
    desk.queue.reload();
  }
}

/** A conflict can mean that someone else decided the line. Reading the list tells. */
function leaveDecided(desk: Desk, ids: readonly string[], failure: Failure): void {
  if (failure.code !== "conflict") {
    return;
  }
  refresh(desk, ids, ({ gone }) => {
    if (gone.length > 0) {
      desk.sayDecided();
    }
  });
}

/** A moved hash replaces that row, or reads the queue again when none came back. */
function showMoved(
  desk: Desk,
  rows: readonly ReviewCard[],
  shown: readonly ReviewCard[],
  clicked: ReviewCard,
  failure: Failure,
): void {
  if (failure.code !== "proposal_changed") {
    return;
  }
  const next = movedCard(rows, failure, clicked);
  if (next === null) {
    desk.queue.reload();
    return;
  }
  desk.setChanged(take(desk, next, shown.find((item) => item.id === next.id)));
}

/** The refusals of a bulk confirm that end the dialog. */
const BULK_STALE = new Set(["attestation_mismatch", "proposal_changed", "group_incomplete"]);

/**
 * Confirm the selection. After a moved proposal the rows that changed are
 * replaced and lose their tick; a summary that moved reads the queue again.
 */
export function confirmSelection(
  desk: Desk,
  rows: readonly ReviewCard[],
  summary: AttestationSummary,
  end: {
    readonly done: () => void;
    readonly close: () => void;
    readonly dismiss: () => void;
    readonly moved: (moved: Moved) => void;
  },
): void {
  saveThenConfirm(desk, rows, {
    confirm: (ready) => desk.actions.bulk(ready, summary),
    done: () => {
      drop(desk, rows.map((row) => row.id));
      end.done();
    },
    refused: (ready, failure) => { bulkRefused(desk, ready, failure, end); },
    unsaved: end.dismiss,
  });
}

function bulkRefused(
  desk: Desk,
  rows: readonly ReviewCard[],
  failure: Failure,
  end: { readonly close: () => void; readonly moved: (moved: Moved) => void },
): void {
  if (!BULK_STALE.has(failure.code)) {
    return;
  }
  end.close();
  if (failure.code !== "proposal_changed") {
    desk.queue.reload();
    return;
  }
  const next = movedCard(rows, failure);
  if (next === null) {
    refresh(desk, rows.map((row) => row.id), end.moved);
    return;
  }
  desk.queue.apply({ type: "keep", card: next });
  end.moved({ changed: [next.id], gone: [] });
}

/** True when the line differs from what the engine holds. */
export function isEdited(list: Listed, card: ReviewCard): boolean {
  const before = list.stored.find((item) => item.id === card.id);
  return before !== undefined && !sameDraft(card, before);
}
