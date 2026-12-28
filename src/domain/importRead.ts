import { CSV_PARSER, readOptions, type CsvOptions } from "./csvOptions.ts";
import { num as signed } from "./json.ts";

/** One import, as the list and the page after an upload show it. */
export interface ImportRow {
  readonly id: string;
  readonly accountId: string;
  readonly accountName: string;
  readonly fileName: string;
  readonly status: string;
  readonly createdAt: string;
  /** The first and the last day of the lines, or empty texts. */
  readonly from: string;
  readonly to: string;
  readonly pending: number;
  readonly confirmed: number;
  readonly skipped: number;
  readonly lines: number;
  readonly possibleDuplicates: number;
  /** Null when the file holds no balances. The first fifty rows that do not agree have their number. */
  readonly balance: { readonly count: number; readonly rows: readonly number[] } | null;
  readonly bands: Readonly<Record<"high" | "medium" | "low", number>>;
  /** The engine is still working out proposals. */
  readonly refreshing: boolean;
}

/** What an upload answers. The rest of the import is read after it. */
export interface Uploaded {
  readonly id: string;
  readonly pending: number;
  readonly skipped: number;
  readonly possibleDuplicates: number;
}

/** An account a file can belong to. */
export interface AccountChoice {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  /** The engine refuses every file of an account without a default scope. */
  readonly scoped: boolean;
}

/** A saved way to read a CSV. */
export interface Profile {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly parser: string;
  /** The only account it is for, or null. */
  readonly accountId: string | null;
  /** Null when the engine cannot use them, as with the ones of release 0.1.0. */
  readonly options: CsvOptions | null;
}

export interface ImportCatalog {
  readonly accounts: readonly AccountChoice[];
  readonly profiles: readonly Profile[];
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A count. An amount can be negative, so it is read with `signed`. */
function num(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) ? Math.max(0, value) : 0;
}

/** The objects with an id. */
function rows(value: unknown): readonly Record<string, unknown>[] {
  const items: unknown = record(value)?.items;
  return Array.isArray(items) ? items.map(withId).filter((row) => row !== null) : [];
}

function withId(value: unknown): Record<string, unknown> | null {
  const body = record(value);
  return body === null || text(body.id) === "" ? null : body;
}

export function readAccounts(value: unknown): readonly AccountChoice[] {
  return rows(value).map((row) => ({ id: text(row.id), name: text(row.name), currency: text(row.currency), scoped: text(row.default_scope_id) !== "" }));
}

export function readProfiles(value: unknown): readonly Profile[] {
  return rows(value).map(profileOf);
}

/** One saved profile, or null when the answer has none. */
export function readProfile(value: unknown): Profile | null {
  const row = withId(value);
  return row === null ? null : profileOf(row);
}

function profileOf(row: Record<string, unknown>): Profile {
  return {
    id: text(row.id),
    code: text(row.code),
    name: text(row.name),
    parser: text(row.parser),
    accountId: text(row.account_id) || null,
    options: row.parser === CSV_PARSER ? readOptions(row.options) : null,
  };
}

/** The imports of a page. */
export function readImports(value: unknown): readonly ImportRow[] {
  return rows(value).map(importOf);
}

/** One import, or null when the answer has none. */
export function readImport(value: unknown): ImportRow | null {
  const row = withId(value);
  return row === null ? null : importOf(row);
}

function importOf(row: Record<string, unknown>): ImportRow {
  const bands = record(row.bands);
  return {
    id: text(row.id),
    accountId: text(row.account_id),
    accountName: text(row.account_name),
    fileName: text(row.file_name),
    status: text(row.status),
    createdAt: text(row.created_at),
    from: text(row.period_start),
    to: text(row.period_end),
    pending: num(row.pending),
    confirmed: num(row.confirmed),
    skipped: num(row.skipped),
    lines: num(row.lines),
    possibleDuplicates: num(row.possible_duplicates),
    balance: balanceOf(row.balance),
    bands: { high: num(bands?.high), medium: num(bands?.medium), low: num(bands?.low) },
    refreshing: row.refresh_pending === true,
  };
}

function balanceOf(value: unknown): ImportRow["balance"] {
  const body = record(value);
  if (body === null) {
    return null;
  }
  const named: readonly unknown[] = Array.isArray(body.mismatch_rows) ? body.mismatch_rows : [];
  return { count: num(body.mismatch_count), rows: named.map(num).filter((row) => row > 0) };
}

/** The counts of an upload, or null when the answer has no import. */
export function readUploaded(value: unknown): Uploaded | null {
  const body = withId(value);
  return body === null ? null : { id: text(body.id), pending: num(body.pending), skipped: num(body.skipped), possibleDuplicates: num(body.possible_duplicates) };
}

/** What a revert changed outside the file it removed. */
export interface Reverted {
  readonly unlinked: number;
  readonly reopened: number;
}

/** `unlinked_count` and `reopened_count` of a revert. */
export function revertCounts(value: unknown): Reverted {
  const body = record(value);
  return { unlinked: num(body?.unlinked_count), reopened: num(body?.reopened_count) };
}

/** A registered transaction that someone changed after it was confirmed. */
interface EditedLine {
  readonly id: string;
  readonly day: string;
  readonly description: string;
  readonly amountMinor: number;
}

/** Why a revert was refused. `count` can be larger than the list: the engine names the first fifty. */
export interface EditedLines {
  readonly count: number;
  readonly lines: readonly EditedLine[];
}

/** The lines that a refused revert names. An engine before 0.4.0 names none. */
export function editedLines(problem: unknown): EditedLines {
  const body = record(problem);
  const lines = rows({ items: body?.edited_lines }).flatMap((row) => {
    const amountMinor = signed(row.amount_minor);
    return amountMinor === null ? [] : [{ id: text(row.id), day: text(row.value_date), description: text(row.description), amountMinor }];
  });
  return { count: Math.max(num(body?.edited_count), lines.length), lines };
}

/** The import that a refusal names because it already has the file, or null. */
export function earlierImport(problem: unknown): string | null {
  const errors = record(problem)?.errors;
  const named = Array.isArray(errors) ? errors.map(record).find((error) => error?.code === "already_imported") : undefined;
  return text(named?.message) || null;
}
