/** What the options of a CSV probably are. A person sees the result and corrects it. Pure. */

import { DATE_FORMATS, DELIMITERS, MOST_SKIPPED, type CsvField, type CsvOptions } from "./csvOptions.ts";
import { csvRows, decode, foldTitle, isOriginal, isUtf8, previewLines, readDay, tableOf, type Table } from "./csvPreview.ts";

/** How many rows a guess looks at. The preview needs the skipped ones too. */
const SAMPLED = MOST_SKIPPED + 30;

/** The rows of a sample, and the ones that are data. */
export function sampleTable(bytes: Uint8Array, options: CsvOptions): Table {
  return tableOf(csvRows(decode(bytes, options.encoding), options.delimiter, SAMPLED), options);
}

/** The options after a change of how the file is cut into columns, which makes the old columns wrong. */
export function recut(bytes: Uint8Array, options: CsvOptions): CsvOptions {
  return { ...options, columns: guessColumns(sampleTable(bytes, options), options.header_row) };
}

/** The options that fit the start of a file. */
export function guessOptions(bytes: Uint8Array, currency: string): CsvOptions {
  const encoding = isUtf8(bytes) ? "utf-8" : "cp1252";
  const text = decode(bytes, encoding);
  const delimiter = bestDelimiter(text);
  const rows = csvRows(text, delimiter, SAMPLED);
  const { skipped, header_row } = titleRow(rows);
  const base = { delimiter, encoding, skip_rows: Math.min(skipped, MOST_SKIPPED), header_row } as const;
  const table = tableOf(rows, base);
  const amounts = table.records.flatMap((record) => record.filter(isAmount));
  const decimal = amounts.some((cell) => /\.\d{1,2}$/u.test(cell)) && !amounts.some((cell) => /,\d{1,2}$/u.test(cell)) ? "." : ",";
  return {
    ...base,
    columns: guessColumns(table, header_row),
    date_format: dateFormat(table),
    decimal_separator: decimal,
    thousands_separator: thousandsOf(amounts, decimal),
    amount_sign: "as_is",
    default_currency: currency,
  };
}

/** Files of the same bank have groups in some months only, so the usual mark is chosen even when none is there. */
function thousandsOf(amounts: readonly string[], decimal: "," | "."): CsvOptions["thousands_separator"] {
  if (amounts.some((cell) => /\d \d/u.test(cell))) {
    return " ";
  }
  return decimal === "," ? "." : ",";
}

function bestDelimiter(text: string): string {
  const scores = DELIMITERS.map((delimiter) => {
    const { width, count } = usualWidth(csvRows(text, delimiter, SAMPLED));
    return { delimiter, score: width * count };
  });
  return scores.reduce((best, item) => item.score > best.score ? item : best).delimiter;
}

/** How many columns most rows have. A row with one column is a title or a note. */
function usualWidth(rows: readonly (readonly string[])[]): { readonly width: number; readonly count: number } {
  const counts = new Map<number, number>();
  for (const { length } of rows) {
    if (length > 1) {
      counts.set(length, (counts.get(length) ?? 0) + 1);
    }
  }
  return [...counts].map(([width, count]) => ({ width, count }))
    .reduce((best, item) => item.count > best.count ? item : best, { width: 0, count: 0 });
}

/** The titles are right above the first row that has a day and an amount. Rows before them, padded or not, are notes. */
function titleRow(rows: readonly (readonly string[])[]): { readonly skipped: number; readonly header_row: boolean } {
  const { width } = usualWidth(rows);
  const first = rows.findIndex((row) => row.some((cell, at) => isDay(cell) && row.some((other, index) => index !== at && isAmount(other))));
  const above = rows[first - 1] ?? [];
  if (first >= 0) {
    const header_row = above.length === width && above.filter((cell) => cell.trim() !== "").length > 1;
    return { skipped: header_row ? first - 1 : first, header_row };
  }
  return { skipped: Math.max(0, rows.findIndex((row) => row.length === width)), header_row: true };
}

function isDay(cell: string): boolean {
  return DATE_FORMATS.some((format) => readDay(cell, format) !== null);
}

function isAmount(cell: string): boolean {
  return /^[+-]?\s*\d[\d., \u00a0]*$/u.test(cell.trim());
}

/** The format of the first column with dates. */
function dateFormat(table: Table): string {
  const formats = columnsOf(table).map(formatOf).filter((format) => format !== null);
  return formats[0] ?? DATE_FORMATS[0];
}

/** The format that reads the most cells, when it reads half of them. */
function formatOf(cells: readonly string[]): string | null {
  const scores = DATE_FORMATS.map((format) => ({ format, count: cells.filter((cell) => readDay(cell, format) !== null).length }));
  const best = scores.reduce((most, item) => item.count > most.count ? item : most);
  return best.count > 0 && best.count * 2 >= cells.length ? best.format : null;
}

/** A few cells can be wrong, or belong to a note at the end of the file. */
function mostlyAmounts(cells: readonly string[]): boolean {
  return cells.filter(isAmount).length * 2 >= cells.length;
}

/** The cells of each column that say something. */
function columnsOf({ header, records }: Table): readonly (readonly string[])[] {
  const width = Math.max(header.length, records[0]?.length ?? 0);
  return Array.from({ length: width }, (_, index) => records.map((record) => (record[index] ?? "").trim()).filter((cell) => cell !== ""));
}

interface Titled {
  readonly column: string;
  readonly title: string;
  readonly cells: readonly string[];
}

const TITLES = {
  value: /valor|value/u,
  amount: /montante|valor|import|amount|value/u,
  debit: /debit|debito|saida/u,
  credit: /credit|credito|entrada/u,
  balance: /saldo|balance/u,
  currency: /moeda|divisa|currency/u,
  description: /descri|detalhe|detail|texto|memo|movimento/u,
} as const;

/** True when the options read the first line of the file. */
export function fits(bytes: Uint8Array, options: CsvOptions): boolean {
  return previewLines(sampleTable(bytes, options), options)[0]?.amount.ok === true;
}

/** Which column is what, by its cells first and then by its title. */
function guessColumns(table: Table, headed: boolean): CsvOptions["columns"] {
  const all = columnsOf(table).map((cells, index): Titled => ({
    column: headed ? (table.header[index] ?? "").trim() : String(index),
    title: foldTitle(table.header[index] ?? ""),
    cells,
  })).filter((item) => item.column !== "");
  const days = all.filter((item) => formatOf(item.cells) !== null);
  const numbers = all.filter((item) => !days.includes(item) && mostlyAmounts(item.cells));
  const texts = all.filter((item) => !days.includes(item) && !numbers.includes(item));
  return {
    ...dayColumns(days),
    description: (titled(texts, TITLES.description) ?? longest(texts))?.column ?? "",
    ...amountColumns(numbers),
    ...optionalColumn("balance", titled(numbers, TITLES.balance)),
    ...optionalColumn("currency", titled(texts, TITLES.currency)),
    ...optionalColumn("original_amount", texts.find((item) => item.cells.length > 0 && item.cells.every(isOriginal))),
  };
}

function dayColumns(days: readonly Titled[]): CsvOptions["columns"] {
  const valued = titled(days, TITLES.value) ?? days[1] ?? days[0];
  const booked = days.find((item) => item !== valued) ?? valued;
  return { booking_date: booked?.column ?? "", value_date: valued?.column ?? "" };
}

function amountColumns(numbers: readonly Titled[]): CsvOptions["columns"] {
  const [debit, credit] = [titled(numbers, TITLES.debit), titled(numbers, TITLES.credit)];
  if (debit !== undefined && credit !== undefined) {
    return { debit: debit.column, credit: credit.column };
  }
  const amount = titled(numbers, TITLES.amount) ?? numbers.find((item) => !TITLES.balance.test(item.title));
  return { amount: amount?.column ?? "" };
}

function optionalColumn(field: CsvField, found: Titled | undefined): CsvOptions["columns"] {
  return found === undefined ? {} : { [field]: found.column };
}

function titled(items: readonly Titled[], pattern: RegExp): Titled | undefined {
  return items.find((item) => pattern.test(item.title));
}

function longest(items: readonly Titled[]): Titled | undefined {
  const size = (item: Titled) => item.cells.join("").length;
  return items.reduce<Titled | undefined>((best, item) => best === undefined || size(item) > size(best) ? item : best, undefined);
}
