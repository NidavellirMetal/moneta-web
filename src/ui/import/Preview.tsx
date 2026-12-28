import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { missingField, type CsvField, type CsvOptions } from "../../domain/csvOptions.ts";
import { isReadable, previewLines, type PreviewLine, type Read, type Table } from "../../domain/csvPreview.ts";
import { formatDay, formatMoney } from "../../domain/format.ts";
import { DataTable } from "../kit/DataTable.tsx";
import { Icon } from "../kit/Icon.tsx";
import type { Column } from "../kit/look.ts";
import { RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";

const PREVIEW = "import-preview";
const STATE = "import-preview-state";
const WARN = "warn";
const END = "end" as const;

/** The first lines, as the engine will probably read them. The file is read in the browser. */
export function Preview({ table, options }: { readonly table: Table; readonly options: CsvOptions }) {
  const { t } = useTranslation();
  const lines = missingField(options) === null ? previewLines(table, options) : [];
  const bad = lines.filter((line) => !isReadable(line)).length;
  return (
    <section className="import-preview" aria-label={t("import.preview")}>
      <h3>{t("import.preview")}</h3>
      <p role="status" data-testid={STATE}>{bad > 0 ? <><Icon name={WARN} />{t("import.preview_bad", { count: bad, total: lines.length })}</> : t(lines.length === 0 ? "import.preview_none" : "import.preview_ok")}</p>
      {lines.length === 0 ? null : <Lines lines={lines} options={options} />}
    </section>
  );
}

function Lines({ lines, options }: { readonly lines: readonly PreviewLine[]; readonly options: CsvOptions }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const day = (cell: Read<string>) => <AsRead cell={cell} show={(value) => formatDay(value, locale)} bad={t("import.bad_date")} />;
  const money = (cell: Read<number>, { currency }: PreviewLine) => <AsRead cell={cell} show={(value) => formatMoney(value, currency.value, locale)} bad={t("import.bad_amount")} />;
  const words = (cell: Read<string>) => <AsRead cell={cell} show={(value) => value} bad={t("import.bad_text")} />;
  const rowId = (line: PreviewLine) => String(line.row);
  const label = t("import.preview");
  if (!wide) {
    return (
      <RowList
        testId={PREVIEW}
        label={label}
        rows={lines}
        rowId={rowId}
        face={(line) => ({
          title: line.description.raw === "" ? t("import.bad_text") : line.description.raw,
          end: money(line.amount, line),
          detail: day(line.booking),
        })}
      />
    );
  }
  const shows = (field: CsvField) => (options.columns[field] ?? "") !== "";
  const columns: readonly Column<PreviewLine>[] = [
    { id: "row", header: t("import.row"), align: "end", main: true, cell: (line) => line.row },
    { id: "booking", header: t("import.booking_date"), cell: (line) => day(line.booking) },
    { id: "value", header: t("import.value_date"), spare: true, cell: (line) => day(line.value) },
    { id: "description", header: t("import.description"), wide: true, cell: (line) => words(line.description) },
    { id: "amount", header: t("import.amount"), align: "end", cell: (line) => money(line.amount, line) },
    ...(shows("currency") ? [{ id: "currency", header: t("import.currency"), cell: (line: PreviewLine) => words(line.currency) }] : []),
    ...(shows("balance") ? [{ id: "balance", header: t("import.balance"), align: END, cell: (line: PreviewLine) => money(line.balance, line) }] : []),
    ...(shows("original_amount") ? [{ id: "original", header: t("import.original"), align: END, cell: (line: PreviewLine) => <AsRead cell={line.original} show={(value) => value} bad={t("import.bad_amount")} /> }] : []),
  ];
  return <DataTable testId={PREVIEW} caption={label} columns={columns} rows={lines} rowId={rowId} />;
}

/** What the file says and what it was read as. A cell that is not readable says so in words. */
function AsRead<Value>({ cell, show, bad }: { readonly cell: Read<Value>; readonly show: (value: Value) => ReactNode; readonly bad: string }) {
  if (!cell.ok) {
    return <span className="cell-bad"><Icon name={WARN} />{[cell.raw, bad].filter((part) => part !== "").join(" · ")}</span>;
  }
  if (cell.value === null) {
    return null;
  }
  const shown = show(cell.value);
  return shown === cell.raw ? shown : <span className="cell-two cell-read"><span>{cell.raw}</span> <span>→ {shown}</span></span>;
}
