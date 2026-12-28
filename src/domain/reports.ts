import type { CategoryAmount } from "./household.ts";
import { listed, num, record, text, type Row } from "./json.ts";

/** The tabs of the reports page. The card statements have their own page. */
export const REPORT_TABS = ["annual", "trends", "tags", "people"] as const;

type ReportTab = (typeof REPORT_TABS)[number];

/** Trend axes the engine accepts. */
export const TREND_DIMENSIONS = ["category", "subcategory", "tag", "beneficiary", "merchant"] as const;

type TrendDimension = (typeof TREND_DIMENSIONS)[number];

/** One year alone, or three on top of each other. */
export type Overlay = 1 | 3;

/** What a report address asks for. */
export interface ReportQuery {
  readonly tab: ReportTab;
  /** The last year, as `YYYY`. */
  readonly year: string;
  readonly dimension: TrendDimension;
  /** The code of a category, the name of a tag, the id of a person, or the text of a merchant. Empty chooses none. */
  readonly key: string;
  readonly years: Overlay;
}

interface Waiting {
  readonly pendingCount: number;
  readonly pendingMinor: number;
}

export interface AnnualYear {
  /** `YYYY`. */
  readonly period: string;
  readonly totalMinor: number;
  readonly categories: readonly CategoryAmount[];
}

export interface AnnualReport extends Waiting {
  readonly years: readonly AnnualYear[];
}

export interface TrendPoint {
  readonly period: string;
  readonly amountMinor: number;
}

/** A monthly series, oldest first. The engine sends spending above zero. */
export interface TrendReport extends Waiting {
  readonly points: readonly TrendPoint[];
}

/** What was spent on one member of the household. */
interface PersonTotal {
  readonly id: string;
  readonly name: string;
  readonly totalMinor: number;
}

export interface PeopleReport extends Waiting {
  readonly people: readonly PersonTotal[];
}

export interface TagTotal {
  readonly name: string;
  readonly totalMinor: number;
  readonly first: string;
  readonly last: string;
}

export interface TagReport extends Waiting {
  readonly tags: readonly TagTotal[];
}

const TABS: Readonly<Record<string, ReportTab>> = {
  "/reports/trends": "trends",
  "/reports/tags": "tags",
  "/reports/people": "people",
};
const YEAR = /^\d{4}$/;

/** Read an address. Anything that is missing or unknown gets the value of the bare page. */
export function reportQuery(path: string, now: Date): ReportQuery {
  const [bare = "", text = ""] = path.split("?");
  const query = new URLSearchParams(text);
  const dimension = TREND_DIMENSIONS.find((item) => item === query.get("dimension"));
  return {
    tab: TABS[bare] ?? "annual",
    year: yearOf(query, now),
    dimension: dimension ?? "category",
    key: query.get("key") ?? "",
    years: query.get("years") === "3" ? 3 : 1,
  };
}

/** An address of before has days and no year. */
function yearOf(query: URLSearchParams, now: Date): string {
  const asked = [query.get("year") ?? "", (query.get("to") ?? "").slice(0, 4)].find((value) => YEAR.test(value) && Number(value) > 0);
  return asked ?? String(now.getFullYear());
}

/** The address of a report. The year stays between the tabs, and the series only in the trends. */
export function reportHref({ tab, year, dimension, key, years }: ReportQuery): string {
  const query = new URLSearchParams({ year });
  if (tab === "trends") {
    query.set("dimension", dimension);
    if (key !== "") {
      query.set("key", key);
    }
    if (years === 3) {
      query.set("years", "3");
    }
  }
  return `/reports/${tab}?${query.toString()}`;
}

/** The days that a report reads: the year, and for an overlay the two before it. */
export function reportDays({ year, years }: Pick<ReportQuery, "year" | "years">): { readonly from: string; readonly to: string } {
  const first = String(Math.max(1, Number(year) - years + 1)).padStart(4, "0");
  return { from: `${first}-01-01`, to: `${year}-12-31` };
}

/** One line of an overlay: the twelve months of a year. */
export interface YearLine {
  readonly year: string;
  readonly values: readonly (number | null)[];
}

/**
 * Cut a series into its years, the last one first. A month after `month` has not
 * happened, so its line stops there and does not fall to zero.
 */
export function yearLines(points: readonly TrendPoint[], month: string): readonly YearLine[] {
  const years = [...new Set(points.map((point) => point.period.slice(0, 4)))].sort().reverse();
  const known = new Map(points.map((point) => [point.period, point.amountMinor]));
  return years.map((year) => ({
    year,
    values: Array.from({ length: 12 }, (_, index) => {
      const period = `${year}-${String(index + 1).padStart(2, "0")}`;
      return period > month ? null : known.get(period) ?? null;
    }),
  }));
}

/** Everyone that something was spent on, the largest first as the engine sends them. */
export function readPeople(value: unknown): PeopleReport | null {
  const found = report(value, "beneficiaries", readPerson);
  return found === null ? null : { ...found.waiting, people: found.rows };
}

/** Every year with spending, oldest first. */
export function readAnnual(value: unknown): AnnualReport | null {
  const found = report(value, "years", readYear);
  return found === null ? null : { ...found.waiting, years: found.rows };
}

/** One monthly series. */
export function readTrend(value: unknown): TrendReport | null {
  const found = report(value, "points", readPoint);
  return found === null ? null : { ...found.waiting, points: found.rows };
}

/** The tags of a span, the largest first. */
export function readTags(value: unknown): TagReport | null {
  const found = report(value, "tags", readTag);
  return found === null ? null : { ...found.waiting, tags: found.rows.toSorted((a, b) => b.totalMinor - a.totalMinor) };
}

/** A report without its rows or its pending figure is not a report. A broken row is left out. */
function report<T>(value: unknown, name: string, read: (row: Row) => T | null) {
  const body = record(value);
  const pending = record(body?.pending);
  const rows = body?.[name];
  const count = num(pending?.count);
  const total = num(pending?.total_minor);
  if (!Array.isArray(rows) || count === null || total === null) {
    return null;
  }
  return { waiting: { pendingCount: count, pendingMinor: total }, rows: listed(rows, read) };
}

function readYear(row: Row): AnnualYear | null {
  const year = num(row.year);
  const total = num(row.total_minor);
  return year === null || total === null || !Array.isArray(row.categories)
    ? null
    : { period: String(year).padStart(4, "0"), totalMinor: total, categories: listed(row.categories, readAmount) };
}

function readAmount(row: Row): CategoryAmount | null {
  const amount = num(row.amount_minor);
  const label = record(row.label);
  return amount === null || text(row.code) === ""
    ? null
    : { code: text(row.code), label: { pt: text(label?.["pt-PT"]), en: text(label?.en) }, amountMinor: amount };
}

function readPoint(row: Row): TrendPoint | null {
  const amount = num(row.amount_minor);
  return amount === null || text(row.period) === "" ? null : { period: text(row.period), amountMinor: amount };
}

function readPerson(row: Row): PersonTotal | null {
  const total = num(row.total_minor);
  return total === null || text(row.member_id) === "" ? null : { id: text(row.member_id), name: text(row.display_name), totalMinor: total };
}

function readTag(row: Row): TagTotal | null {
  const total = num(row.total_minor);
  return total === null || text(row.name) === ""
    ? null
    : { name: text(row.name), totalMinor: total, first: text(row.first), last: text(row.last) };
}
