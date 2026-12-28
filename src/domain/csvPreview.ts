/**
 * A small CSV reader, to show what the engine will probably read. It follows
 * the parser of the engine, which decides. The text of a file stays in the
 * browser. Pure.
 */

import type { CsvField, CsvOptions } from "./csvOptions.ts";

/** How much of a file the preview reads. */
export const SAMPLE_BYTES = 64 * 1024;
const PREVIEWED = 10;
const LONGEST_DESCRIPTION = 500;

/** The start of a file as a text. A byte that the encoding does not have becomes a mark. */
export function decode(bytes: Uint8Array, encoding: CsvOptions["encoding"]): string {
  return new TextDecoder(encoding === "utf-8" ? "utf-8" : "windows-1252").decode(bytes, { stream: true });
}

/** True when the bytes are UTF-8. The last letter may be cut. */
export function isUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** The first rows of a CSV. A quoted field can hold the separator, a line break, and a doubled quote. */
export function csvRows(text: string, delimiter: string, most: number): readonly (readonly string[])[] {
  const rows: (readonly string[])[] = [];
  let at = 0;
  while (at < text.length && rows.length < most) {
    const row = rowAt(text, delimiter, at);
    rows.push(row.cells);
    at = row.next;
  }
  return rows;
}

function rowAt(text: string, delimiter: string, start: number): { readonly cells: readonly string[]; readonly next: number } {
  if (isBreak(text[start])) {
    return { cells: [], next: afterBreak(text, start) };
  }
  const cells: string[] = [];
  let at = start;
  for (;;) {
    const field = fieldAt(text, delimiter, at);
    cells.push(field.value);
    if (text[field.end] !== delimiter) {
      return { cells, next: afterBreak(text, field.end) };
    }
    at = field.end + 1;
  }
}

function isBreak(letter: string | undefined): boolean {
  return letter === "\n" || letter === "\r";
}

function afterBreak(text: string, at: number): number {
  return text.startsWith("\r\n", at) ? at + 2 : at + 1;
}

function fieldAt(text: string, delimiter: string, start: number): { readonly value: string; readonly end: number } {
  const quoted = text[start] === '"' ? quotedAt(text, start + 1) : { value: "", end: start };
  let end = quoted.end;
  while (end < text.length && text[end] !== delimiter && !isBreak(text[end])) {
    end += 1;
  }
  return { value: quoted.value + text.slice(quoted.end, end), end };
}

/** The text up to the closing quote, and the place behind it. */
function quotedAt(text: string, start: number): { readonly value: string; readonly end: number } {
  let value = "";
  let from = start;
  for (;;) {
    const quote = text.indexOf('"', from);
    if (quote < 0) {
      return { value: value + text.slice(from), end: text.length };
    }
    value += text.slice(from, quote);
    if (text[quote + 1] !== '"') {
      return { value, end: quote + 1 };
    }
    value += '"';
    from = quote + 2;
  }
}

/** What each part of a date format reads. Fixed patterns, because a format can come from a saved profile. */
const PARTS: Readonly<Record<string, RegExp>> = { "%d": /^\d{1,2}/u, "%m": /^\d{1,2}/u, "%Y": /^\d{4}/u, "%y": /^\d{2}/u };

/** A day as `YYYY-MM-DD`, or null when the text is not one in this format. */
export function readDay(text: string, format: string): string | null {
  const found: Record<string, string> = {};
  let rest = text.trim();
  for (const token of format.match(/%.?|[^%]/gsu) ?? []) {
    const part = startOf(rest, token);
    if (part === null) {
      return null;
    }
    found[token] = part;
    rest = rest.slice(part.length);
  }
  const stamp = stampOf({ short: found["%y"], year: found["%Y"], month: found["%m"], day: found["%d"] });
  return rest === "" && isDay(stamp) ? stamp : null;
}

/** What one part of a format takes from the start of the text. */
function startOf(rest: string, token: string): string | null {
  if (token.startsWith("%")) {
    return PARTS[token]?.exec(rest)?.[0] ?? null;
  }
  return rest.startsWith(token) ? token : null;
}

/** A short year follows the parser: 69 and later are in the last century, which the engine refuses. */
function stampOf({ short = "", year = short < "69" ? `20${short}` : `19${short}`, month = "", day = "" }: Readonly<Record<string, string | undefined>>): string {
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** The engine accepts the years from 2000 to 2100. */
function isDay(stamp: string): boolean {
  const day = new Date(`${stamp}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(stamp) && stamp >= "2000" && stamp < "2101";
}

/** An amount in minor units, or null when the text is not one with these separators. */
export function readMinor(text: string, separators: Pick<CsvOptions, "decimal_separator" | "thousands_separator">): number | null {
  const signed = text.replaceAll("\u00a0", "").trim();
  const plain = plainAmount(signed.replace(/^[+-]\s*/u, ""), separators);
  if (!/^(?=.)\d{0,13}(\.\d{1,2})?$/u.test(plain)) {
    return null;
  }
  const minor = Number(plain.replace(/^(\d*)\.?(\d*)$/u, (_, whole: string, cents: string) => whole + cents.padEnd(2, "0")));
  return signed.startsWith("-") && minor !== 0 ? -minor : minor;
}

/** The amount with a point and without groups. A text that is not an amount stays one that is not. */
function plainAmount(body: string, { decimal_separator: decimal, thousands_separator: thousands }: Pick<CsvOptions, "decimal_separator" | "thousands_separator">): string {
  const at = body.indexOf(decimal);
  const whole = at < 0 ? body : body.slice(0, at);
  const digits = thousands === "" ? whole : ungrouped(whole, thousands);
  return at < 0 ? digits : `${digits.replaceAll(".", "?")}.${body.slice(at + 1)}`;
}

function ungrouped(whole: string, thousands: string): string {
  const [first = "", ...rest] = whole.split(thousands);
  const sound = rest.length === 0 || (/^\d{1,3}$/u.test(first) && rest.every((group) => /^\d{3}$/u.test(group)));
  return sound ? [first, ...rest].join("") : whole;
}

/** The engine compares titles without accents, case, and repeated spaces. */
export function foldTitle(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/gu, " ");
}

/** One cell: what the file says, and what it was read as. */
export interface Read<Value> {
  readonly raw: string;
  readonly value: Value | null;
  /** False when the engine would refuse the file for this cell. */
  readonly ok: boolean;
}

/** One line as the engine will probably read it. */
export interface PreviewLine {
  /** The number of the row in the file, as the engine counts. */
  readonly row: number;
  readonly booking: Read<string>;
  readonly value: Read<string>;
  readonly description: Read<string>;
  readonly amount: Read<number>;
  readonly currency: Read<string>;
  readonly balance: Read<number>;
  /** What a purchase in another currency cost there. */
  readonly original: Read<string>;
}

/** The rows of a file, apart from the ones to skip. */
export interface Table {
  /** The titles, or an empty list for a file without them. */
  readonly header: readonly string[];
  readonly records: readonly (readonly string[])[];
}

export function tableOf(rows: readonly (readonly string[])[], options: Pick<CsvOptions, "skip_rows" | "header_row">): Table {
  const kept = rows.slice(options.skip_rows);
  return options.header_row ? { header: kept[0] ?? [], records: kept.slice(1) } : { header: [], records: kept };
}

/** The columns to choose from: the title, or the number and the first cell of a file without titles. */
export function columnChoices(table: Table, options: Pick<CsvOptions, "header_row">): readonly { readonly value: string; readonly label: string }[] {
  if (options.header_row) {
    const titles = new Map(table.header.map((title) => [foldTitle(title), title.trim()]));
    return [...titles].filter(([fold]) => fold !== "").map(([, title]) => ({ value: title, label: title }));
  }
  return (table.records[0] ?? []).map((cell, index) => ({ value: String(index), label: `${String(index + 1)}: ${cell.trim()}` }));
}

/** The place of a column, or -1. Of two columns with one title, the engine takes the last. */
export function columnIndex(table: Table, options: Pick<CsvOptions, "header_row">, column: string): number {
  if (options.header_row) {
    return column === "" ? -1 : table.header.map(foldTitle).lastIndexOf(foldTitle(column));
  }
  return /^\d+$/u.test(column) ? Number(column) : -1;
}

/** The first lines. The engine stops at the first row without a date. */
export function previewLines(table: Table, options: CsvOptions): readonly PreviewLine[] {
  const first = options.skip_rows + (options.header_row ? 2 : 1);
  const cell = (record: readonly string[], field: CsvField) => cellOf(record, columnIndex(table, options, options.columns[field] ?? ""));
  const end = table.records.findIndex((record) => cell(record, "booking_date") === "");
  const lines = table.records.slice(0, end < 0 ? PREVIEWED : Math.min(end, PREVIEWED));
  return lines.map((record, at) => lineOf((field) => cell(record, field), options, first + at));
}

function cellOf(record: readonly string[], index: number): string {
  return (record[index] ?? "").replaceAll("\u00a0", " ").trim();
}

function lineOf(cell: (field: CsvField) => string, options: CsvOptions, row: number): PreviewLine {
  const day = (field: CsvField) => read(cell(field), (text) => readDay(text, options.date_format));
  const currency = cell("currency");
  return {
    row,
    booking: day("booking_date"),
    value: day("value_date"),
    description: read(cell("description"), (text) => text !== "" && text.length <= LONGEST_DESCRIPTION ? text : null),
    amount: amountOf(cell, options),
    currency: read(currency === "" ? options.default_currency : currency, (text) => /^\p{Lu}{3}$/u.test(text) ? text : null),
    balance: optional(cell("balance"), options),
    original: read(cell("original_amount"), (text) => text === "" || isOriginal(text) ? text : null),
  };
}

/** `10,00USD`: the engine reads the amount and the currency from one cell, and only like this. */
export function isOriginal(text: string): boolean {
  return /^-?\d+(\.\d{3})*,\d{2}[A-Z]{3}$/u.test(text);
}

function read<Value>(raw: string, reader: (text: string) => Value | null): Read<Value> {
  const value = reader(raw);
  return { raw, value, ok: value !== null };
}

function optional(raw: string, options: CsvOptions): Read<number> {
  return raw === "" ? { raw, value: null, ok: true } : read(raw, (text) => readMinor(text, options));
}

function amountOf(cell: (field: CsvField) => string, options: CsvOptions): Read<number> {
  const turn = (minor: number) => options.amount_sign === "invert" && minor !== 0 ? -minor : minor;
  if (options.columns.amount !== undefined) {
    const one = read(cell("amount"), (text) => readMinor(text, options));
    return { ...one, value: one.value === null ? null : turn(one.value) };
  }
  const [out, back] = [optional(cell("debit"), options), optional(cell("credit"), options)];
  const ok = out.ok && back.ok;
  return { raw: [out.raw, back.raw].filter((text) => text !== "").join(" / "), value: ok ? turn((back.value ?? 0) - (out.value ?? 0)) : null, ok };
}

/** True when the engine can read every cell of the line. */
export function isReadable(line: PreviewLine): boolean {
  return [line.booking, line.value, line.description, line.amount, line.currency, line.balance, line.original].every((cell) => cell.ok);
}
