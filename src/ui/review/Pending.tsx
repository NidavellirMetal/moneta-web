import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCatalog } from "../../api/review.ts";
import { groupIds, heads, type ReviewCard } from "../../domain/review.ts";
import type { Change } from "../../domain/reviewMoved.ts";
import type { Tab } from "../../domain/reviewQueue.ts";
import { LoadMore } from "../kit/RowList.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { Bulk } from "./Bulk.tsx";
import { CardView } from "./Card.tsx";
import { Upcoming } from "./Decided.tsx";
import { confirmOne, type Desk } from "./decisions.ts";
import { editedGroup, editLabel } from "./edit.ts";
import type { QueueList } from "./useQueue.ts";

const MODE = "review-mode";

/** Under this many lines, the next page is read before the person runs out. */
const FEW = 20;

type Mode = "cards" | "table";

/** What the two views show about the last decision. */
export interface Marked {
  readonly changed: Change | null;
  readonly unsaved: boolean;
}

/** One list of lines that wait, as a table or one card at a time. */
export function Pending({ tab, list, desk, catalog, marked, decided, below, onPutAside, onConfirmed, onRegistered, onUndo }: {
  readonly tab: Exclude<Tab, "aside">;
  readonly list: QueueList;
  readonly desk: Desk;
  readonly catalog: ReviewCatalog;
  readonly marked: Marked;
  /** The list of what this visit decided. */
  readonly decided: ReactNode;
  readonly onPutAside: (card: ReviewCard, reason: "duplicate" | "not_ours") => void;
  readonly onConfirmed: (card: ReviewCard, txnIds: readonly string[]) => void;
  readonly onRegistered: (heads: readonly ReviewCard[], lines: number) => void;
  /** What is shown under the card, such as an offer of a rule. */
  readonly below: ReactNode;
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
          changed={marked.changed !== null}
          unsaved={marked.unsaved}
          caption={t(tab === "high" ? "review.tab_high" : "review.tab_decide")}
          selected={selected}
          onSelect={setSelected}
          onDecide={open}
          onRegistered={onRegistered}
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
              edited={editedGroup(list, card)}
              busy={desk.writing.busy}
              onStep={(step) => { setAt(Math.max(0, Math.min(groups.length - 1, place + step))); }}
              onLabel={(index, field, code) => { editLabel(desk, card, index, field, code); }}
              onParts={(parts) => {
                desk.queue.apply({ type: "edit", card: { ...card, parts } });
                desk.setChanged(null);
              }}
              onRevert={() => { desk.queue.apply({ type: "revert", ids: groupIds(list.cards, card.id) }); }}
              onConfirm={() => { confirmOne(desk, card, (txnIds) => { onConfirmed(card, txnIds); }); }}
              onSkip={(reason) => { onPutAside(card, reason); }}
              onUndo={onUndo}
            />
            {below}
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

function useReadAhead(list: QueueList, shown: number): void {
  const { end, moreBusy, moreFailure, more } = list.pages;
  const short = shown < FEW && !end && !moreBusy && moreFailure === null;
  useEffect(() => {
    if (short) {
      more();
    }
  }, [short, more]);
}
