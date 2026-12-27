import { useTranslation } from "react-i18next";

import { EVERY_LINE, filterQuery, lineHref, listHref, type LineFilter } from "../../domain/filters.ts";
import { formatDay } from "../../domain/format.ts";
import type { TxnCatalog, TxnRow } from "../../domain/txnRead.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { LoadMore, RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { categoryNames, scopeNames } from "./labels.ts";
import type { Lines } from "./useLines.ts";

const TXN = "txn";
const LIST = "txn-list";
const MORE = "txn-more";
const EMPTY = "txn-empty";
const NO_RESULT = "txn-no-result";
const IMPORT = "/import";

/** The registered lines of the filters: a table, or the lines of each day on a phone. */
export function LineList({ lines, catalog, filter, open, onNavigate }: {
  readonly lines: Lines;
  readonly catalog: TxnCatalog;
  readonly filter: LineFilter;
  /** The id of the line that is open beside the list. */
  readonly open: string | null;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  if (lines.rows === null) {
    return <Waiting prefix={LIST} what={t("txn.what")} failure={lines.failure} onRetry={lines.reload} />;
  }
  return (
    <>
      <Reloaded prefix={LIST} what={t("txn.what")} load={lines} />
      {lines.rows.length === 0
        ? <NoLines filtered={filterQuery(filter) !== ""} onNavigate={onNavigate} />
        : (
          <>
            <Totals lines={lines} />
            <Rows rows={lines.rows} added={lines.added} catalog={catalog} filter={filter} open={open} onNavigate={onNavigate} />
            <LoadMore testId={MORE} count={lines.rows.length} end={lines.end} busy={lines.moreBusy} failure={lines.moreFailure} onMore={lines.more} />
          </>
        )}
    </>
  );
}

/** What the filters match on every page, loaded or not. */
function Totals({ lines }: { readonly lines: Lines }) {
  const { t } = useTranslation();
  if (lines.totals === null) {
    return null;
  }
  return (
    <p className="txn-totals" data-testid={`${TXN}-totals`}>
      <span>{t("txn.total", { count: lines.totals.count })}</span>
      <MoneyCell minor={lines.totals.totalMinor} />
    </p>
  );
}

function NoLines({ filtered, onNavigate }: { readonly filtered: boolean; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  return filtered
    ? <EmptyState testId={NO_RESULT} text={t("txn.no_result")} action={<ButtonLink href={listHref(EVERY_LINE)} onNavigate={onNavigate}>{t("kit.filter.clear")}</ButtonLink>} />
    : <EmptyState testId={EMPTY} text={t("txn.empty")} action={<ButtonLink variant="primary" href={IMPORT} onNavigate={onNavigate}>{t("nav.import")}</ButtonLink>} />;
}

function Rows({ rows, added, catalog, filter, open, onNavigate }: {
  readonly rows: readonly TxnRow[];
  readonly added: number | null;
  readonly catalog: TxnCatalog;
  readonly filter: LineFilter;
  readonly open: string | null;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const shared = {
    rows,
    rowId: (row: TxnRow) => row.id,
    rowHref: (row: TxnRow) => lineHref(row.id, filter),
    onNavigate,
    focusRow: added,
  };
  if (!wide) {
    return (
      <RowList
        {...shared}
        testId={`${TXN}-rows`}
        label={t("nav.transactions")}
        groupBy={(row) => formatDay(row.valueDate, locale, "long")}
        face={(row) => ({
          title: row.description,
          end: <MoneyCell minor={row.amountMinor} />,
          detail: [
            scopeNames(row, catalog, locale),
            categoryNames(row, catalog, locale),
            row.allocations.length > 1 ? t("txn.parts", { count: row.allocations.length }) : "",
          ].filter((word) => word !== "").join(" · "),
        })}
      />
    );
  }
  const columns: readonly Column<TxnRow>[] = [
    { id: "date", header: t("txn.date"), cell: (row) => <time dateTime={row.valueDate}>{formatDay(row.valueDate, locale)}</time> },
    { id: "text", header: t("txn.description"), main: true, wide: true, cell: (row) => <Name row={row} /> },
    { id: "scope", header: t("txn.scope"), cell: (row) => scopeNames(row, catalog, locale) },
    { id: "category", header: t("txn.category"), cell: (row) => categoryNames(row, catalog, locale) },
    { id: "amount", header: t("txn.amount"), align: "end", cell: (row) => <MoneyCell minor={row.amountMinor} /> },
  ];
  return <DataTable {...shared} testId={`${TXN}-table`} caption={t("nav.transactions")} columns={columns} current={open} />;
}

const PARTS_MARK = "÷";

/** The text of the bank, and how many parts the line has when it is split. */
function Name({ row }: { readonly row: TxnRow }) {
  const { t } = useTranslation();
  const parts = row.allocations.length;
  return (
    <span className="txn-name">
      <span className="txn-text">{row.description}</span>
      {parts > 1 ? (
        <>
          <span className="badge" aria-hidden="true">{`${PARTS_MARK}${String(parts)}`}</span>
          <span className="sr-only">{t("txn.parts", { count: parts })}</span>
        </>
      ) : null}
    </span>
  );
}
