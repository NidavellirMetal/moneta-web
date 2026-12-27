import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { EVERY_LINE, filterQuery, lineHref, listHref, type LineFilter } from "../../domain/filters.ts";
import { formatDay } from "../../domain/format.ts";
import type { TxnCatalog, TxnRow } from "../../domain/txnRead.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { Column, Selection } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { LoadMore, RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { BulkBar, PhoneBar, PickButton, useSelection, type LineEdit } from "./Bulk.tsx";
import { CutDialog } from "./CutDialog.tsx";
import { LabelDialog } from "./LabelDialog.tsx";
import { categoryNames, scopeNames } from "./labels.ts";
import type { Lines } from "./useLines.ts";

const TXN = "txn";
const LIST = "txn-list";
const MORE = "txn-more";
const EMPTY = "txn-empty";
const NO_RESULT = "txn-no-result";
const IMPORT = "/import";

/** The registered lines of the filters: a table, or the lines of each day on a phone. */
export function LineList({ lines, actions, catalog, filter, open, onEdited, onNavigate }: {
  readonly lines: Lines;
  readonly actions: LedgerActions;
  readonly catalog: TxnCatalog;
  readonly filter: LineFilter;
  /** The id of the line that is open beside the list. */
  readonly open: string | null;
  /** Lines that were changed here, as they are now. */
  readonly onEdited: (rows: readonly TxnRow[]) => void;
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
            <Editable rows={lines.rows} lines={lines} actions={actions} catalog={catalog} filter={filter} open={open} onEdited={onEdited} onNavigate={onNavigate} />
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

interface EditableProps {
  readonly rows: readonly TxnRow[];
  readonly lines: Lines;
  readonly actions: LedgerActions;
  readonly catalog: TxnCatalog;
  readonly filter: LineFilter;
  readonly open: string | null;
  /** Lines that were changed here, as they are now. */
  readonly onEdited: (rows: readonly TxnRow[]) => void;
  readonly onNavigate: (path: string) => void;
}

/** The lines, with what changes the labels of one or of many. */
function Editable(props: EditableProps) {
  const { rows, actions, catalog, filter, onEdited } = props;
  const wide = useMedia(WIDE);
  const [edit, setEdit] = useState<{ readonly kind: LineEdit; readonly rows: readonly TxnRow[] } | null>(null);
  const [picking, setPicking] = useState(false);
  const selection = useSelection(rows, filter);
  const onEdit = (kind: LineEdit, chosen: readonly TxnRow[]) => { setEdit({ kind, rows: chosen }); };
  const pick = (on: boolean) => {
    setPicking(on);
    selection.clear();
  };
  return (
    <>
      {wide ? (
        <>
          <LineTable {...props} selection={selection.box} onEdit={onEdit} />
          <BulkBar chosen={selection.chosen} onClear={selection.clear} onEdit={onEdit} />
        </>
      ) : (
        <>
          <PickButton picking={picking} onPick={pick} />
          <LineRows {...props} selection={picking ? selection.box : undefined} />
          {picking ? <PhoneBar chosen={selection.chosen} onEdit={onEdit} /> : null}
        </>
      )}
      {edit === null ? null : <EditDialog {...edit} catalog={catalog} actions={actions} onClose={() => { setEdit(null); }} onSaved={onEdited} />}
    </>
  );
}

function EditDialog({ kind, ...props }: {
  readonly kind: LineEdit;
  readonly rows: readonly TxnRow[];
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onClose: () => void;
  readonly onSaved: (rows: readonly TxnRow[]) => void;
}) {
  return kind === "cut" ? <CutDialog {...props} /> : <LabelDialog kind={kind} {...props} />;
}

function shared({ rows, lines, filter, onNavigate }: EditableProps) {
  return {
    rows,
    rowId: (row: TxnRow) => row.id,
    rowHref: (row: TxnRow) => lineHref(row.id, filter),
    onNavigate,
    focusRow: lines.added,
  };
}

function LineRows({ selection, ...props }: EditableProps & { readonly selection: Selection<TxnRow> | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { catalog } = props;
  return (
    <RowList
      {...shared(props)}
      testId={`${TXN}-rows`}
      label={t("nav.transactions")}
      groupBy={(row) => formatDay(row.valueDate, locale, "long")}
      selection={selection}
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

function LineTable({ selection, onEdit, ...props }: EditableProps & {
  readonly selection: Selection<TxnRow>;
  readonly onEdit: (kind: LineEdit, rows: readonly TxnRow[]) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { catalog, open } = props;
  const columns: readonly Column<TxnRow>[] = [
    { id: "date", header: t("txn.date"), cell: (row) => <time dateTime={row.valueDate}>{formatDay(row.valueDate, locale)}</time> },
    { id: "text", header: t("txn.description"), main: true, wide: true, cell: (row) => <Name row={row} /> },
    {
      id: "scope",
      header: t("txn.scope"),
      cell: (row) => <LabelCell row={row} what={t("txn.scope")} label={scopeNames(row, catalog, locale)} onEdit={() => { onEdit("scope", [row]); }} />,
    },
    {
      id: "category",
      header: t("txn.category"),
      spare: true,
      cell: (row) => <LabelCell row={row} what={t("txn.category")} label={categoryNames(row, catalog, locale)} onEdit={() => { onEdit("category", [row]); }} />,
    },
    { id: "amount", header: t("txn.amount"), align: "end", cell: (row) => <MoneyCell minor={row.amountMinor} /> },
  ];
  return <DataTable {...shared(props)} testId={`${TXN}-table`} caption={t("nav.transactions")} columns={columns} current={open} selection={selection} />;
}

/** A label of a line, and the button that changes it. The parts of a split line change in its editor. */
function LabelCell({ row, what, label, onEdit }: {
  readonly row: TxnRow;
  readonly what: string;
  readonly label: string;
  readonly onEdit: () => void;
}) {
  const { t } = useTranslation();
  return row.allocations.length > 1
    ? <span>{label}</span>
    : <button type="button" className="cell-edit" aria-label={t("txn.change_name", { what, label, line: row.description })} onClick={onEdit}>{label}</button>;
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
