import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCatalog } from "../../api/review.ts";
import { refused, type Failure } from "../../api/outcome.ts";
import { sameSummary, summarize, type AttestationSummary } from "../../domain/attestation.ts";
import { chosenCards, groupIds, heads, sameDraft, selectionReady, withGroupLabel, type ReviewCard } from "../../domain/review.ts";
import { selectList, needsThought, type Grouping, type Tab } from "../../domain/reviewQueue.ts";
import { AttestDialog } from "../AttestDialog.tsx";
import { Button } from "../kit/Button.tsx";
import { LoadMore } from "../kit/RowList.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { Alert } from "../Remote.tsx";
import { CardView } from "./Card.tsx";
import { Upcoming } from "./Decided.tsx";
import { confirmOne, confirmSelection, type Desk } from "./decisions.ts";
import { ReviewTable } from "./Table.tsx";
import type { QueueList } from "./useQueue.ts";

const MODE = "review-mode";
const SELECT_LIST = "review-select-list";
const GROUP = "review-group";
const CONFIRM_SELECTED = "review-confirm-selected";

const NOTICE = "review-notice";

/** Under this many lines, the next page is read before the person runs out. */
const FEW = 20;

type Mode = "cards" | "table";

/** What the two views show about the last decision. */
export interface Marked {
  readonly changed: boolean;
  readonly unsaved: boolean;
}

/** One list of lines that wait, as a table or one card at a time. */
export function Pending({ tab, list, desk, catalog, marked, decided, onPutAside, onConfirmed, onUndo }: {
  readonly tab: Exclude<Tab, "aside">;
  readonly list: QueueList;
  readonly desk: Desk;
  readonly catalog: ReviewCatalog;
  readonly marked: Marked;
  /** The list of what this visit decided. */
  readonly decided: ReactNode;
  readonly onPutAside: (card: ReviewCard, reason: "duplicate" | "not_ours") => void;
  readonly onConfirmed: (card: ReviewCard, txnIds: readonly string[]) => void;
  /** Restore what was last put aside. */
  readonly onUndo: () => void;
}) {
  const { t } = useTranslation();
  const wide = useMedia(WIDE);
  const [chosen, setMode] = useState<Mode | null>(null);
  const [at, setAt] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const mode = chosen ?? (wide && tab === "high" ? "table" : "cards");
  const groups = heads(list.cards);
  useReadAhead(list, groups.length);
  const place = Math.max(0, Math.min(at, groups.length - 1));
  const card = groups[place];
  const open = (id: string) => {
    setAt(groups.findIndex((item) => item.id === id));
    setMode("cards");
  };
  return (
    <>
      <ToggleGroup
        label={t("review.view")}
        testId={MODE}
        value={mode}
        items={[{ id: "table", label: t("review.table") }, { id: "cards", label: t("review.cards") }]}
        onChange={setMode}
      />
      {mode === "table" ? (
        <Bulk
          list={list}
          desk={desk}
          catalog={catalog}
          marked={marked}
          caption={t(tab === "high" ? "review.tab_high" : "review.tab_decide")}
          selected={selected}
          onSelect={setSelected}
          onDecide={open}
        />
      ) : null}
      {mode === "cards" && card !== undefined ? (
        <div className="board">
          <div className="board-main">
            <CardView
              card={card}
              members={list.cards.filter((item) => item.groupId !== null && item.groupId === card.groupId)}
              catalog={catalog}
              original={desk.actions.original}
              index={place + 1}
              total={groups.length}
              present={groups.map((item) => item.id)}
              failure={desk.writing.failure}
              changed={marked.changed}
              unsaved={marked.unsaved}
              edited={editedIn(list, card)}
              busy={desk.writing.busy}
              onStep={(step) => { setAt(Math.max(0, Math.min(groups.length - 1, place + step))); }}
              onLabel={(index, field, code) => { edit(desk, card, index, field, code); }}
              onParts={(parts) => {
                desk.queue.apply({ type: "edit", card: { ...card, parts } });
                desk.setChanged(false);
              }}
              onRevert={() => { desk.queue.apply({ type: "revert", ids: groupIds(list.cards, card.id) }); }}
              onConfirm={() => { confirmOne(desk, card, (txnIds) => { onConfirmed(card, txnIds); }); }}
              onSkip={(reason) => { onPutAside(card, reason); }}
              onUndo={onUndo}
            />
          </div>
          <div className="board-side">
            <Upcoming cards={groups.slice(place + 1, place + 3)} />
            {decided}
          </div>
        </div>
      ) : decided}
      <LoadMore count={groups.length} end={list.pages.end} busy={list.pages.moreBusy} failure={list.pages.moreFailure} onMore={list.pages.more} />
    </>
  );
}

/** The table with what confirms many lines at once. */
function Bulk({ list, desk, catalog, marked, caption, selected, onSelect, onDecide }: {
  readonly list: QueueList;
  readonly desk: Desk;
  readonly catalog: ReviewCatalog;
  readonly marked: Marked;
  readonly caption: string;
  readonly selected: ReadonlySet<string>;
  readonly onSelect: (selected: ReadonlySet<string>) => void;
  readonly onDecide: (id: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [grouping, setGrouping] = useState<Grouping>("label");
  const [opened, setOpened] = useState<AttestationSummary | null>(null);
  const eligible = (row: ReviewCard) => !needsThought(row, list.stored);
  const ids = new Set([...selected].flatMap((id) => groupIds(list.cards, id)));
  const rows = chosenCards(list.cards, ids);
  const current = summarize(rows, catalog.scopes);
  const openDialog = () => {
    if (current === null) {
      desk.writing.fail(refused(422, "scope_required"));
      return;
    }
    setOpened(current);
  };
  return (
    <>
      <div className="review-bar">
        <Button testId={SELECT_LIST} onClick={() => { onSelect(selectList(list.cards, eligible)); }}>
          {t("review.select_list", { count: selectList(list.cards, eligible).size })}
        </Button>
        <ToggleGroup
          label={t("review.group_by")}
          testId={GROUP}
          value={grouping}
          items={[{ id: "label", label: t("review.group_label") }, { id: "date", label: t("review.group_date") }]}
          onChange={setGrouping}
        />
        <Button variant="primary" testId={CONFIRM_SELECTED} blocked={selectionReady(list.cards, ids) ? null : t("review.select_first")} onClick={openDialog}>
          {t("review.confirm_selected", { count: rows.length })}
        </Button>
      </div>
      <Notices failure={desk.writing.failure} marked={marked} />
      <ReviewTable
        caption={caption}
        list={list}
        catalog={catalog}
        grouping={grouping}
        selected={selected}
        busy={desk.writing.busy}
        onSelect={onSelect}
        onEdit={(card, field, code) => {
          edit(desk, card, 0, field, code);
          onSelect(new Set([...selected].filter((id) => !groupIds(list.cards, card.id).includes(id))));
        }}
        onDecide={onDecide}
      />
      {opened === null ? null : (
        <AttestDialog
          summary={opened}
          cards={rows}
          scopes={catalog.scopes}
          locale={locale}
          stale={current === null || !sameSummary(current, opened)}
          busy={desk.writing.busy}
          failure={desk.writing.failure}
          onCancel={() => { setOpened(null); }}
          onConfirm={() => {
            if (current !== null && sameSummary(current, opened)) {
              confirmSelection(desk, rows, current, {
                close: () => {
                  onSelect(new Set());
                  setOpened(null);
                },
                dismiss: () => { setOpened(null); },
              });
            }
          }}
        />
      )}
    </>
  );
}

/** True when the line or one of its fees differs from what the engine holds. */
function editedIn(list: QueueList, card: ReviewCard): boolean {
  const members = new Set(groupIds(list.cards, card.id));
  return chosenCards(list.cards, members).some((item) => {
    const before = list.stored.find((row) => row.id === item.id);
    return before !== undefined && !sameDraft(item, before);
  });
}

/** Keep a label the person chose as a draft of the line and of its fees. */
function edit(desk: Desk, card: ReviewCard, index: number, field: "scopeCode" | "categoryCode", code: string): void {
  for (const changed of withGroupLabel(desk.list.cards, card, index, field, code)) {
    desk.queue.apply({ type: "edit", card: changed });
  }
  desk.setChanged(false);
}

function Notices({ failure, marked }: { readonly failure: Failure | null; readonly marked: Marked }) {
  const { t } = useTranslation();
  return (
    <>
      <Alert testId={NOTICE} failure={failure} />
      {marked.unsaved ? <p data-testid="review-unsaved">{t("review.unsaved")}</p> : null}
      {marked.changed ? <p data-testid="review-changed">{t("review.changed")}</p> : null}
    </>
  );
}

function useReadAhead(list: QueueList, shown: number): void {
  const { end, moreBusy, moreFailure, more } = list.pages;
  const short = shown < FEW && !end && !moreBusy && moreFailure === null;
  useEffect(() => {
    if (short) {
      more();
    }
  }, [short, more]);
}
