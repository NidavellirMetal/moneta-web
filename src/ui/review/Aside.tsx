import { useState } from "react";
import { useTranslation } from "react-i18next";

import { groupIds, type ReviewCard } from "../../domain/review.ts";
import { formatMinor } from "../../domain/format.ts";
import { Button } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { LoadMore } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useReadAhead, type QueueList } from "./useQueue.ts";

const ASIDE = "review-aside";

/** The lines that were put aside, by a person or by the engine, each with its way back. */
export function AsideTable({ caption, list, busy, onRestore }: {
  readonly caption: string;
  readonly list: QueueList;
  readonly busy: boolean;
  readonly onRestore: (ids: readonly string[]) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { cards, pages } = list;
  const [asked, setAsked] = useState(false);
  useReadAhead(list, cards.length);
  const named = (card: ReviewCard) => `${t("review.restore")}: ${card.description}, ${formatMinor(card.amountMinor, locale)}`;
  const columns: readonly Column<ReviewCard>[] = [
    { id: "date", header: t("review.column_date"), spare: true, cell: (card) => <time>{card.valueDate}</time> },
    { id: "text", header: t("review.column_description"), main: true, wide: true, cell: (card) => card.description },
    { id: "reason", header: t("review.column_reason"), cell: (card) => t(reasonKey(card.skipReason ?? "")) },
    { id: "amount", header: t("review.column_amount"), align: "end", cell: (card) => <MoneyCell minor={card.amountMinor} /> },
    {
      id: "restore",
      header: t("review.column_action"),
      cell: (card) => (
        <Button testId={`review-restore-${card.id}`} aria-label={named(card)} busy={busy} onClick={() => { onRestore(groupIds(cards, card.id)); }}>
          {t("review.restore")}
        </Button>
      ),
    },
  ];
  return (
    <>
      {cards.length === 0 ? null : <DataTable testId={ASIDE} caption={caption} columns={columns} rows={cards} rowId={(card) => card.id} focusRow={asked ? pages.added : null} />}
      <LoadMore count={cards.length} end={pages.end} busy={pages.moreBusy} failure={pages.moreFailure} onMore={() => { setAsked(true); pages.more(); }} />
    </>
  );
}

function reasonKey(reason: string): "review.reason_duplicate" | "review.reason_not_ours" | "review.reason_unstated" {
  if (reason === "duplicate") {
    return "review.reason_duplicate";
  }
  return reason === "not_ours" ? "review.reason_not_ours" : "review.reason_unstated";
}
