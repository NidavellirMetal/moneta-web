import { useTranslation } from "react-i18next";

import { formatMinor, type Locale } from "../../domain/format.ts";
import { codeLabel, type ReviewCard } from "../../domain/review.ts";
import { labelKey, needsThought, tableRows, type Grouping, type Listed, type TableRow } from "../../domain/reviewQueue.ts";
import type { CodedChoice, PartSource } from "../../domain/txnRead.ts";
import type { ReviewCatalog } from "../../api/review.ts";
import { Badge, Confidence } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";

const TABLE = "review-table";

/** An edit of one label of a line. */
export type Edit = (card: ReviewCard, field: "scopeCode" | "categoryCode", code: string) => void;

type SourceKey =
  | "review.source_rule"
  | "review.source_history"
  | "review.source_model"
  | "review.source_manual"
  | "review.source_legacy"
  | "review.source_inherited"
  | "review.source_template";

/** The keys are written out, so the translation check sees each one. */
function sourceLabel(t: (key: SourceKey) => string, source: PartSource): string {
  const labels: Record<PartSource, () => string> = {
    rule: () => t("review.source_rule"),
    history: () => t("review.source_history"),
    model: () => t("review.source_model"),
    manual: () => t("review.source_manual"),
    legacy: () => t("review.source_legacy"),
    inherited: () => t("review.source_inherited"),
    template: () => t("review.source_template"),
  };
  return labels[source]();
}

/** The loaded lines of one list, one for each group. */
export function ReviewTable({
  caption,
  list,
  catalog,
  grouping,
  selected,
  busy,
  onSelect,
  onEdit,
  onDecide,
}: {
  readonly caption: string;
  readonly list: Listed;
  readonly catalog: ReviewCatalog;
  readonly grouping: Grouping;
  /** The ids of the purchases that are ticked. */
  readonly selected: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onSelect: (selected: ReadonlySet<string>) => void;
  readonly onEdit: Edit;
  /** Open the card of one line. */
  readonly onDecide: (id: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const rows = tableRows(list.cards);
  const stored = new Map(tableRows(list.stored).map((row) => [row.head.id, row.head]));
  const headings = headingsOf(rows.map((row) => stored.get(row.head.id) ?? row.head), grouping, catalog, locale, t("review.group_split"));
  const headingOf = (row: TableRow) => headings.get(row.head.id) ?? "";
  const ordered = grouping === "label" ? rows.toSorted((left, right) => headingOf(left).localeCompare(headingOf(right))) : rows;
  const ready = (row: TableRow) => [row.head, ...row.members].every((card) => !needsThought(card, list.stored));
  const columns: readonly Column<TableRow>[] = [
    { id: "date", header: t("review.column_date"), spare: true, cell: (row) => <time>{row.head.valueDate}</time> },
    { id: "text", header: t("review.column_description"), main: true, wide: true, cell: (row) => <Description row={row} list={list} onDecide={onDecide} /> },
    { id: "scope", header: t("review.column_scope"), spare: true, cell: (row) => <Picker card={row.head} field="scopeCode" choices={catalog.scopes} busy={busy} onEdit={onEdit} /> },
    { id: "category", header: t("review.column_category"), spare: true, cell: (row) => <Picker card={row.head} field="categoryCode" choices={catalog.categories} busy={busy} onEdit={onEdit} /> },
    { id: "band", header: t("review.column_band"), spare: true, cell: (row) => row.head.band === "" ? null : <Confidence band={row.head.band} /> },
    { id: "source", header: t("review.column_source"), spare: true, cell: (row) => row.head.parts[0] === undefined ? "" : sourceLabel(t, row.head.parts[0].source) },
    { id: "amount", header: t("review.column_amount"), align: "end", cell: (row) => <MoneyCell minor={row.head.amountMinor} /> },
  ];
  return (
    <DataTable
      testId={TABLE}
      caption={caption}
      columns={columns}
      rows={ordered}
      rowId={(row) => row.head.id}
      groupBy={headingOf}
      selection={{
        selected,
        onChange: onSelect,
        can: ready,
        label: (row) => t("review.select_row", { name: row.head.description, amount: formatMinor(row.head.amountMinor, locale) }),
      }}
    />
  );
}

/**
 * The heading of each line: its date, or the labels the engine holds for it
 * with the number of lines and their sum.
 */
function headingsOf(
  heads: readonly ReviewCard[],
  grouping: Grouping,
  catalog: ReviewCatalog,
  locale: Locale,
  split: string,
): ReadonlyMap<string, string> {
  if (grouping === "date") {
    return new Map(heads.map((card) => [card.id, card.valueDate]));
  }
  const names = new Map(heads.map((card) => [card.id, labelName(card, catalog, locale, split)]));
  const totals = new Map<string, { count: number; minor: number }>();
  for (const card of heads) {
    const name = names.get(card.id) ?? "";
    const total = totals.get(name) ?? { count: 0, minor: 0 };
    totals.set(name, { count: total.count + 1, minor: total.minor + card.amountMinor });
  }
  return new Map(heads.map((card) => {
    const name = names.get(card.id) ?? "";
    const total = totals.get(name) ?? { count: 0, minor: 0 };
    return [card.id, `${name} · ${String(total.count)} · ${formatMinor(total.minor, locale)}`];
  }));
}

function labelName(card: ReviewCard, catalog: ReviewCatalog, locale: Locale, split: string): string {
  const key = labelKey(card);
  return key === null ? split : `${codeLabel(catalog.scopes, key.scope, locale)} · ${codeLabel(catalog.categories, key.category, locale)}`;
}

function Description({ row, list, onDecide }: { readonly row: TableRow; readonly list: Listed; readonly onDecide: (id: string) => void }) {
  const { t } = useTranslation();
  const { head } = row;
  return (
    <>
      <span>{head.description}</span>
      {row.members.map((member) => (
        <span key={member.id} className="review-fee">
          <span>{member.description}</span>
          <MoneyCell minor={member.amountMinor} />
          <span>{t("review.follows")}</span>
        </span>
      ))}
      {head.defaultScope ? <Badge tone="warn">{t("review.default_scope")}</Badge> : null}
      {head.duplicateOf === null ? null : <Badge tone="warn">{t("review.duplicate")}</Badge>}
      {[head, ...row.members].some((card) => needsThought(card, list.stored)) ? (
        <Button variant="quiet" testId={`review-decide-${head.id}`} onClick={() => { onDecide(head.id); }}>{t("review.decide")}</Button>
      ) : null}
    </>
  );
}

/** One label of a line with one part. A split shows every part as text. */
function Picker({ card, field, choices, busy, onEdit }: {
  readonly card: ReviewCard;
  readonly field: "scopeCode" | "categoryCode";
  readonly choices: readonly CodedChoice[];
  readonly busy: boolean;
  readonly onEdit: Edit;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [part, ...others] = card.parts;
  if (part === undefined || others.length > 0) {
    return <span>{card.parts.map((item) => codeLabel(choices, item[field], locale)).join(", ")}</span>;
  }
  const column = field === "scopeCode" ? t("review.column_scope") : t("review.column_category");
  return (
    <select
      data-testid={`review-table-${field === "scopeCode" ? "scope" : "category"}-${card.id}`}
      aria-label={`${column}, ${card.description}`}
      disabled={busy}
      value={part[field]}
      onChange={(event) => { onEdit(card, field, event.target.value); }}
    >
      <option value="">{t("review.none")}</option>
      {choices.map((choice) => <option key={choice.id} value={choice.code}>{codeLabel(choices, choice.code, locale)}</option>)}
    </select>
  );
}
