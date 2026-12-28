import type { ReportWindow } from "./household.ts";
import { num, record, text } from "./json.ts";

interface Bilingual {
  readonly pt: string;
  readonly en: string;
}

interface CashbackStatement {
  readonly id: string;
  readonly period: string;
  readonly eligibleMinor: number;
  readonly reportedMinor: number;
  readonly estimatedMinor: number;
  readonly differenceMinor: number;
}

interface CashbackMonth {
  readonly period: string;
  readonly reportedMinor: number;
  readonly estimatedMinor: number;
}

export interface CashbackReport {
  readonly program: string;
  readonly year: number;
  readonly pendingCount: number;
  readonly pendingMinor: number;
  readonly statements: readonly CashbackStatement[];
  readonly months: readonly CashbackMonth[];
  readonly cumulativeMinor: number;
}

interface CashMonth {
  readonly period: string;
  readonly withdrawalsMinor: number;
  readonly recordedMinor: number;
  readonly unexplainedMinor: number;
}

interface CashLine {
  readonly valueDate: string;
  readonly merchantKey: string;
  readonly amountMinor: number;
}

export interface CashReport {
  readonly pendingCount: number;
  readonly pendingMinor: number;
  readonly months: readonly CashMonth[];
  readonly lines: readonly CashLine[];
}

interface CashAccount {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
}

export interface CodedChoice {
  readonly code: string;
  readonly label: Bilingual;
}

export interface CashCatalog {
  readonly accounts: readonly CashAccount[];
  readonly scopes: readonly CodedChoice[];
  readonly categories: readonly CodedChoice[];
}

export interface CashPage {
  readonly report: CashReport;
  readonly catalog: CashCatalog;
}

/** Fields the cash form collects. Saving them is the confirmation. */
export interface CashDraft {
  readonly accountId: string;
  readonly currency: string;
  readonly date: string;
  readonly description: string;
  readonly amountMinor: number;
  readonly scopeCode: string;
  readonly categoryCode: string;
}

interface CashAllocation {
  readonly scope_code: string;
  readonly category_code: string;
  readonly subcategory_code: null;
  readonly beneficiary_id: null;
  readonly tags: string[];
  readonly amount_minor: number;
  readonly note: null;
  readonly source: "manual";
}

/** A manual cash line. The engine registers it when this body is posted. */
export interface CashBody {
  readonly account_id: string;
  readonly booking_date: string;
  readonly value_date: string;
  readonly description: string;
  readonly txn_type: "purchase";
  readonly amount_minor: number;
  readonly currency: string;
  readonly notes: null;
  readonly allocations: CashAllocation[];
}

export interface CashbackQuery {
  readonly year: number;
  /** The code of a programme. Empty asks for the first one. */
  readonly program: string;
}

export interface CashbackProgram {
  readonly code: string;
  readonly name: string;
  /** False for a programme of a card that is no longer used. */
  readonly active: boolean;
}

/** The programmes, and the year of the one on screen. Without a programme there is no year. */
export interface CashbackPage {
  readonly programs: readonly CashbackProgram[];
  readonly report: CashbackReport | null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FIRST_YEAR = 2000;
const LAST_YEAR = 2100;

/** Cashback year and programme. */
export function cashbackQuery(path: string, now: Date): CashbackQuery {
  return {
    year: cashbackYear(param(path, "year"), now.getFullYear()),
    program: param(path, "program"),
  };
}

/** Cashback address. */
export function cashbackHref(year: string, program: string): string {
  return `/cashback?${new URLSearchParams({ year, program }).toString()}`;
}

/** The programme that the address names, or the first one that is in use. */
export function programShown(programs: readonly CashbackProgram[], code: string): CashbackProgram | null {
  return programs.find((program) => program.code === code) ?? programs[0] ?? null;
}

/** Cash address for one span. */
export function cashHref(window: ReportWindow): string {
  const params = new URLSearchParams();
  params.set("from", window.from);
  params.set("to", window.to);
  return `/cash?${params.toString()}`;
}

/** A positive amount is money spent. Zero is not a line. */
export function cashSpend(minor: number): number | null {
  if (!Number.isInteger(minor) || minor === 0) {
    return null;
  }
  return minor > 0 ? -minor : minor;
}

/** The manual entry, or null when the form is incomplete. */
export function cashEntry(draft: CashDraft): CashBody | null {
  const amount = cashSpend(draft.amountMinor);
  if (!entryReady(draft, amount) || amount === null) {
    return null;
  }
  return {
    account_id: draft.accountId,
    booking_date: draft.date,
    value_date: draft.date,
    description: draft.description.trim(),
    txn_type: "purchase",
    amount_minor: amount,
    currency: draft.currency,
    notes: null,
    allocations: [allocation(draft, amount)],
  };
}

/** Local calendar day as `YYYY-MM-DD`. */
export function isoDate(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

/** One programme for one year. */
export function readCashback(value: unknown): CashbackReport | null {
  const body = record(value);
  const head = cashbackHead(body);
  if (head === null || body === null || !Array.isArray(body.statements) || !Array.isArray(body.months)) {
    return null;
  }
  return {
    ...head,
    statements: body.statements.flatMap(readCashbackStatement),
    months: body.months.flatMap(readCashbackMonth),
  };
}

/** The programmes in use first, and then by name. */
export function readPrograms(value: unknown): readonly CashbackProgram[] | null {
  const rows = items(value);
  return rows === null
    ? null
    : rows.flatMap(readProgram).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
}

/** Withdrawals, recorded cash, and the cash lines. */
export function readCash(value: unknown): CashReport | null {
  const body = record(value);
  const pending = body === null ? null : pendingOf(body.pending);
  if (body === null || pending === null || !Array.isArray(body.months) || !Array.isArray(body.lines)) {
    return null;
  }
  return {
    pendingCount: pending.count,
    pendingMinor: pending.total,
    months: body.months.flatMap(readCashMonth),
    lines: body.lines.flatMap(readCashLine),
  };
}

/** Cash accounts, scopes, and categories for the quick-add form. */
export function readCashCatalog(accounts: unknown, scopes: unknown, categories: unknown): CashCatalog | null {
  const accountRows = items(accounts);
  const scopeRows = items(scopes);
  const categoryRows = items(categories);
  if (accountRows === null || scopeRows === null || categoryRows === null) {
    return null;
  }
  return {
    accounts: accountRows.flatMap(readCashAccount),
    scopes: scopeRows.flatMap(readChoice),
    categories: categoryRows.flatMap(readChoice),
  };
}

function entryReady(draft: CashDraft, amount: number | null): boolean {
  if (amount === null || draft.accountId === "" || draft.currency === "" || draft.scopeCode === "") {
    return false;
  }
  return draft.categoryCode !== "" && draft.description.trim() !== "" && DATE.test(draft.date);
}

function allocation(draft: CashDraft, amount: number): CashAllocation {
  return {
    scope_code: draft.scopeCode,
    category_code: draft.categoryCode,
    subcategory_code: null,
    beneficiary_id: null,
    tags: [],
    amount_minor: amount,
    note: null,
    source: "manual",
  };
}

function cashbackYear(raw: string, current: number): number {
  const year = Number(raw);
  if (raw !== "" && Number.isInteger(year)) {
    return clampYear(year);
  }
  return clampYear(current);
}

function clampYear(year: number): number {
  if (year < FIRST_YEAR) {
    return FIRST_YEAR;
  }
  if (year > LAST_YEAR) {
    return LAST_YEAR;
  }
  return year;
}

function cashbackHead(body: Record<string, unknown> | null): Omit<CashbackReport, "statements" | "months"> | null {
  if (body === null || typeof body.program !== "string") {
    return null;
  }
  const pending = pendingOf(body.pending);
  const cumulative = num(body.cumulative_minor);
  const year = num(body.year);
  if (pending === null || cumulative === null || year === null) {
    return null;
  }
  return {
    program: body.program,
    year,
    pendingCount: pending.count,
    pendingMinor: pending.total,
    cumulativeMinor: cumulative,
  };
}

function readCashbackStatement(value: unknown): CashbackStatement[] {
  const body = record(value);
  const amounts = statementAmounts(body);
  if (amounts === null || body === null || typeof body.id !== "string" || typeof body.period !== "string") {
    return [];
  }
  return [{ id: body.id, period: body.period, ...amounts }];
}

function statementAmounts(body: Record<string, unknown> | null): Pick<
  CashbackStatement,
  "eligibleMinor" | "reportedMinor" | "estimatedMinor" | "differenceMinor"
> | null {
  if (body === null) {
    return null;
  }
  const eligible = num(body.eligible_minor);
  const reported = num(body.reported_minor);
  const estimated = num(body.estimated_minor);
  const difference = num(body.difference_minor);
  if (eligible === null || reported === null || estimated === null || difference === null) {
    return null;
  }
  return { eligibleMinor: eligible, reportedMinor: reported, estimatedMinor: estimated, differenceMinor: difference };
}

function readProgram(value: Record<string, unknown>): CashbackProgram[] {
  return typeof value.code === "string" && typeof value.name === "string"
    ? [{ code: value.code, name: value.name, active: value.active === true }]
    : [];
}

function readCashbackMonth(value: unknown): CashbackMonth[] {
  const body = record(value);
  const reported = body === null ? null : num(body.reported_minor);
  const estimated = body === null ? null : num(body.estimated_minor);
  if (body === null || reported === null || estimated === null || typeof body.period !== "string") {
    return [];
  }
  return [{ period: body.period, reportedMinor: reported, estimatedMinor: estimated }];
}

function readCashMonth(value: unknown): CashMonth[] {
  const body = record(value);
  const amounts = cashMonthAmounts(body);
  if (amounts === null || body === null || typeof body.period !== "string") {
    return [];
  }
  return [{ period: body.period, ...amounts }];
}

function cashMonthAmounts(body: Record<string, unknown> | null): Pick<
  CashMonth,
  "withdrawalsMinor" | "recordedMinor" | "unexplainedMinor"
> | null {
  if (body === null) {
    return null;
  }
  const withdrawals = num(body.withdrawals_minor);
  const recorded = num(body.recorded_minor);
  const unexplained = num(body.unexplained_minor);
  if (withdrawals === null || recorded === null || unexplained === null) {
    return null;
  }
  return { withdrawalsMinor: withdrawals, recordedMinor: recorded, unexplainedMinor: unexplained };
}

function readCashLine(value: unknown): CashLine[] {
  const body = record(value);
  const amount = body === null ? null : num(body.amount_minor);
  if (body === null || amount === null || typeof body.value_date !== "string") {
    return [];
  }
  return [{ valueDate: body.value_date, merchantKey: text(body.merchant_key), amountMinor: amount }];
}

function readCashAccount(value: Record<string, unknown>): CashAccount[] {
  if (value.kind !== "cash" || typeof value.id !== "string" || typeof value.name !== "string") {
    return [];
  }
  if (typeof value.currency !== "string" || value.currency === "") {
    return [];
  }
  return [{ id: value.id, name: value.name, currency: value.currency }];
}

function readChoice(value: Record<string, unknown>): CodedChoice[] {
  if (typeof value.code !== "string" || value.code === "") {
    return [];
  }
  return [{ code: value.code, label: labelOf(value.label) }];
}

function items(value: unknown): readonly Record<string, unknown>[] | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  return body.items.flatMap(rowOf);
}

function rowOf(value: unknown): Record<string, unknown>[] {
  const body = record(value);
  return body === null ? [] : [body];
}

function pendingOf(value: unknown): { readonly count: number; readonly total: number } | null {
  const body = record(value);
  const count = body === null ? null : num(body.count);
  const total = body === null ? null : num(body.total_minor);
  if (count === null || total === null) {
    return null;
  }
  return { count, total };
}

function labelOf(value: unknown): Bilingual {
  const body = record(value);
  if (body === null) {
    return { pt: "", en: "" };
  }
  return { pt: text(body["pt-PT"]), en: text(body.en) };
}

function param(path: string, name: string): string {
  const mark = path.indexOf("?");
  const query = new URLSearchParams(mark < 0 ? "" : path.slice(mark));
  return query.get(name) ?? "";
}
