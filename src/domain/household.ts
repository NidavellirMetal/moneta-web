import { periodDays } from "./period.ts";
import type { Bilingual } from "./txnRead.ts";

/** How a joint or member report is grouped. */
export const REPORT_GROUPS = ["month", "semester", "year"] as const;

export type ReportGroup = (typeof REPORT_GROUPS)[number];

/** The dates and grouping a report reads. The UI always asks for corrected mode. */
export interface ReportWindow {
  readonly from: string;
  readonly to: string;
  readonly group: ReportGroup;
}

/** What a category took. Above zero is money spent. */
export interface CategoryAmount {
  readonly code: string;
  readonly label: Bilingual;
  readonly amountMinor: number;
}

/**
 * The part of the partner, the adult who transfers. The contribution is the
 * first three added up, and the difference is the contribution less the share.
 */
export interface PartnerFigures {
  readonly receivedMinor: number;
  readonly transferredMinor: number;
  /** Below zero. */
  readonly expensesMinor: number;
  readonly contributionMinor: number;
  readonly shareMinor: number;
  readonly differenceMinor: number;
}

/** One joint period. A rate is null in a period shorter than a year. */
export interface JointPeriod {
  readonly period: string;
  readonly totalMinor: number;
  readonly categories: readonly CategoryAmount[];
  /** Null when no two adults settle. */
  readonly partner: PartnerFigures | null;
  readonly fixedRateBp: number | null;
  readonly discretionaryRateBp: number | null;
}

interface Party {
  readonly id: string;
  readonly name: string;
}

/** What the partner owes the payer at the end of the period, since the first line. Below zero, the payer owes. */
export interface Settlement {
  readonly payer: Party;
  readonly partner: Party;
  readonly transferMinor: number;
}

/** The joint document. Pending rows stay out of the totals. */
export interface JointReport {
  readonly pendingCount: number;
  readonly pendingMinor: number;
  readonly periods: readonly JointPeriod[];
  /** Null when no two adults settle. */
  readonly settlement: Settlement | null;
}

/** An amount that `payerId` owes `payeeId` outside the ledger. The engine calls it a payer, but it is a debt. */
export interface Adjustment {
  readonly id: string;
  readonly date: string;
  readonly label: string;
  readonly amountMinor: number;
  readonly payerId: string;
  readonly payeeId: string;
}

/** What a new adjustment sends. */
export interface AdjustmentBody {
  readonly entry_date: string;
  readonly label: string;
  readonly amount_minor: number;
  readonly payer_member_id: string;
  readonly payee_member_id: string;
}

/** One adult's period. A rate is null in a period shorter than a year. */
export interface MemberPeriod {
  readonly period: string;
  readonly receivedMinor: number;
  readonly investedMinor: number;
  readonly categories: readonly CategoryAmount[];
  readonly ownMinor: number;
  readonly shareMinor: number;
  readonly expensesMinor: number;
  readonly differenceMinor: number;
  readonly fixedRateBp: number | null;
  readonly discretionaryRateBp: number | null;
  readonly investmentRateBp: number | null;
}

/** One adult's report. */
export interface MemberReport {
  readonly pendingCount: number;
  readonly pendingMinor: number;
  readonly periods: readonly MemberPeriod[];
}

/** An adult the Pessoal list can open. */
export interface Adult {
  readonly id: string;
  readonly displayName: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The adult id in `/members/:id`, or an empty string on the list. */
export function memberIdFrom(path: string): string {
  const value = bare(path);
  if (!value.startsWith("/members/")) {
    return "";
  }
  return decodeURIComponent(value.slice("/members/".length));
}

/** The query window, or the calendar year of `now` when the query is unusable. */
export function reportWindow(path: string, now: Date): ReportWindow {
  const params = query(path);
  const group = groupOrMonth(params.get("group"));
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to) || from > to) {
    return yearWindow(now.getFullYear(), group);
  }
  return { from, to, group };
}

/** The previous or next calendar year, keeping the grouping. */
export function shiftYear(window: ReportWindow, delta: number): ReportWindow {
  const year = Number(window.from.slice(0, 4)) + delta;
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    return window;
  }
  return yearWindow(year, window.group);
}

/** Conjunta href for a window. */
export function jointHref(window: ReportWindow): string {
  return `/joint?${windowQuery(window)}`;
}

/** One adult's href for a window. */
export function memberHref(id: string, window: ReportWindow): string {
  return `/members/${encodeURIComponent(id)}?${windowQuery(window)}`;
}

/** Read a joint body. A missing grouping is refused. */
export function readJoint(value: unknown): JointReport | null {
  const body = reportBody(value);
  return body === null ? null : { ...pendingOf(body), periods: rowsOf(body.periods, jointPeriod), settlement: settlementOf(body.settlement) };
}

/** Read one adult's body. A missing grouping is refused. */
export function readMember(value: unknown): MemberReport | null {
  const body = reportBody(value);
  return body === null ? null : { ...pendingOf(body), periods: rowsOf(body.periods, memberPeriod) };
}

/** One page of adjustments. A body without `items` is refused. */
export function readAdjustments(value: unknown): readonly Adjustment[] | null {
  const body = record(value);
  return body === null || !Array.isArray(body.items) ? null : rowsOf(body.items, adjustmentOf);
}

/** The scope with this owner, or the joint one without an owner. The report counts the lines of it. */
export function readScopeId(value: unknown, memberId: string | null): string {
  const found = rowsOf(record(value)?.items, (row) => row).find((row) => memberId === null ? row.kind === "joint" : row.member_id === memberId);
  return text(found?.id);
}

/** Active adults from a member page. A body without `items` is refused. */
export function readAdults(value: unknown): readonly Adult[] | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  const found: Adult[] = [];
  for (const item of body.items) {
    const row = record(item);
    if (row !== null && row.kind === "adult" && row.active === true && text(row.id).length > 0) {
      found.push({ id: text(row.id), displayName: text(row.display_name) });
    }
  }
  return found;
}

function yearWindow(year: number, group: ReportGroup): ReportWindow {
  const text = String(year).padStart(4, "0");
  return { from: `${text}-01-01`, to: `${text}-12-31`, group };
}

/** How many years the yearly table compares. The engine takes ten at most. */
const YEARS = 5;

/** What a household page shows: the months or the semesters of one year, or the five years that end with it. */
export function householdWindow(year: string, group: ReportGroup): ReportWindow {
  const window = yearWindow(Number(year), group);
  return group === "year" ? { ...window, from: yearWindow(Math.max(1, Number(year) - YEARS + 1), group).from } : window;
}

/** The days of a period of a report: `2099`, `2099-H1`, or `2099-04`. */
export function spanOf(period: string): { readonly from: string; readonly to: string } {
  const half = halfOf(period);
  if (half === null) {
    return periodDays(period);
  }
  return half.half === 1 ? { from: `${half.year}-01-01`, to: `${half.year}-06-30` } : { from: `${half.year}-07-01`, to: `${half.year}-12-31` };
}

/** The year and the number of a semester. Null for another period. */
export function halfOf(period: string): { readonly year: string; readonly half: 1 | 2 } | null {
  const match = /^(\d{4})-H([12])$/.exec(period);
  return match === null ? null : { year: match[1] ?? "", half: match[2] === "1" ? 1 : 2 };
}

/**
 * How much of the transfer comes from the adjustments: what the partner owes
 * the payer, less the reverse. The engine counts them through the last day.
 */
export function adjustedMinor(rows: readonly Adjustment[], { payer, partner }: Settlement, last: string): number {
  return rows.filter((row) => row.date <= last).reduce((sum, row) => {
    if (row.payerId === partner.id && row.payeeId === payer.id) {
      return sum + row.amountMinor;
    }
    return row.payerId === payer.id && row.payeeId === partner.id ? sum - row.amountMinor : sum;
  }, 0);
}

function windowQuery(window: ReportWindow): string {
  const params = new URLSearchParams();
  params.set("from", window.from);
  params.set("to", window.to);
  params.set("group", window.group);
  return params.toString();
}

function groupOrMonth(value: string | null): ReportGroup {
  return strictGroup(value) ?? "month";
}

function strictGroup(value: string | null): ReportGroup | null {
  if (value === "month" || value === "semester" || value === "year") {
    return value;
  }
  return null;
}

/** A report without its mode or its grouping is not a report. */
function reportBody(value: unknown): Record<string, unknown> | null {
  const body = record(value);
  return body === null || strictGroup(text(body.group)) === null || text(body.mode) === "" ? null : body;
}

function pendingOf(body: Record<string, unknown>): { readonly pendingCount: number; readonly pendingMinor: number } {
  const pending = record(body.pending);
  return { pendingCount: num(pending?.count), pendingMinor: num(pending?.total_minor) };
}

/** The rows of a list that `read` takes. */
function rowsOf<T>(value: unknown, read: (row: Record<string, unknown>) => T | null): readonly T[] {
  return (Array.isArray(value) ? value : []).flatMap((item: unknown) => {
    const row = record(item);
    const found = row === null ? null : read(row);
    return found === null ? [] : [found];
  });
}

function jointPeriod(row: Record<string, unknown>): JointPeriod | null {
  return text(row.period) === "" ? null : {
    period: text(row.period),
    totalMinor: num(row.total_minor),
    categories: rowsOf(row.categories, categoryAmount),
    partner: partnerFigures(record(row.partner)),
    fixedRateBp: rate(row.fixed_rate_bp),
    discretionaryRateBp: rate(row.discretionary_rate_bp),
  };
}

function categoryAmount(row: Record<string, unknown>): CategoryAmount | null {
  return text(row.code) === "" ? null : { code: text(row.code), label: labelOf(row.label), amountMinor: num(row.amount_minor) };
}

function partnerFigures(row: Record<string, unknown> | null): PartnerFigures | null {
  return row === null ? null : {
    receivedMinor: num(row.received_minor),
    transferredMinor: num(row.transferred_minor),
    expensesMinor: num(row.expenses_minor),
    contributionMinor: num(row.contribution_minor),
    shareMinor: num(row.share_minor),
    differenceMinor: num(row.difference_minor),
  };
}

function settlementOf(value: unknown): Settlement | null {
  const body = record(value);
  const payer = partyOf(body?.payer);
  const partner = partyOf(body?.partner);
  return payer === null || partner === null ? null : { payer, partner, transferMinor: num(body?.transfer_minor) };
}

function partyOf(value: unknown): Party | null {
  const body = record(value);
  return body === null || text(body.member_id) === "" ? null : { id: text(body.member_id), name: text(body.display_name) };
}

function adjustmentOf(row: Record<string, unknown>): Adjustment | null {
  return text(row.id) === "" ? null : {
    id: text(row.id),
    date: text(row.entry_date),
    label: text(row.label),
    amountMinor: num(row.amount_minor),
    payerId: text(row.payer_member_id),
    payeeId: text(row.payee_member_id),
  };
}

function memberPeriod(row: Record<string, unknown>): MemberPeriod | null {
  return text(row.period) === "" ? null : {
    period: text(row.period),
    receivedMinor: num(row.received_minor),
    investedMinor: num(row.invested_minor),
    categories: rowsOf(row.categories, categoryAmount),
    ownMinor: num(row.own_minor),
    shareMinor: num(row.share_minor),
    expensesMinor: num(row.expenses_minor),
    differenceMinor: num(row.difference_minor),
    fixedRateBp: rate(row.fixed_rate_bp),
    discretionaryRateBp: rate(row.discretionary_rate_bp),
    investmentRateBp: rate(row.investment_rate_bp),
  };
}

/** A rate that is missing is not a rate of zero. */
function rate(value: unknown): number | null {
  return typeof value === "number" ? num(value) : null;
}

function labelOf(value: unknown): Bilingual {
  const body = record(value);
  return { pt: text(body?.["pt-PT"]), en: text(body?.en) };
}

function bare(path: string): string {
  return path.split("?")[0] ?? path;
}

function query(path: string): URLSearchParams {
  const mark = path.indexOf("?");
  return new URLSearchParams(mark < 0 ? "" : path.slice(mark));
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

function num(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return 0;
  }
  return value;
}
