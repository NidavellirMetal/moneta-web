import { shiftMonth } from "./dashboard.ts";
import { monthDays } from "./period.ts";
import { listPath } from "./txnPath.ts";

/** The filters of the transactions list, by their name in the address. An empty text does not filter. */
const KEYS = [
  "q", "from", "to", "scope", "category", "subcategory", "account", "tag",
  "source", "kind", "min", "max", "split", "linked", "by", "import",
] as const;

type FilterKey = (typeof KEYS)[number];

/** Dates are `YYYY-MM-DD`, amounts are minor units, and labels are ids of the engine. */
export type LineFilter = Readonly<Record<FilterKey, string>>;

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const ID = /^[\w-]{1,64}$/u;
const AMOUNT = /^-?\d{1,12}$/u;
const EITHER = /^(yes|no)$/u;

/** The engine refuses a value of another shape, so an address with one asks for less. */
const SHAPES: Readonly<Record<FilterKey, RegExp>> = {
  q: /\S/u,
  from: DAY,
  to: DAY,
  scope: ID,
  category: ID,
  subcategory: ID,
  account: ID,
  tag: ID,
  source: ID,
  kind: ID,
  min: AMOUNT,
  max: AMOUNT,
  split: EITHER,
  linked: EITHER,
  by: /^me$/u,
  import: ID,
};

function filterOf(value: (key: FilterKey) => string): LineFilter {
  return Object.fromEntries(KEYS.map((key) => [key, value(key)])) as LineFilter;
}

/** Every registered line. */
export const EVERY_LINE: LineFilter = filterOf(() => "");

/** The filters of an address. */
export function readFilter(path: string): LineFilter {
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  return filterOf((key) => {
    const value = query.get(key) ?? "";
    return SHAPES[key].test(value) ? value : "";
  });
}

/** The query of an address, without the question mark. */
export function filterQuery(filter: LineFilter): string {
  return new URLSearchParams(KEYS.filter((key) => filter[key] !== "").map((key) => [key, filter[key]])).toString();
}

/** The filters that a stored view may hold. A typed text can name someone, so it stays out. */
export function viewQuery(filter: LineFilter): string {
  return filterQuery({ ...filter, q: "" });
}

function withQuery(path: string, filter: LineFilter): string {
  const query = filterQuery(filter);
  return query === "" ? path : `${path}?${query}`;
}

/** The list with these filters. */
export function listHref(filter: LineFilter): string {
  return withQuery(listPath(), filter);
}

/** One line, open over the list with these filters. */
export function lineHref(id: string, filter: LineFilter): string {
  return withQuery(`${listPath()}/${id}`, filter);
}

/** The filters as `GET /transactions` names them. */
export interface LineQuery {
  readonly limit: number;
  readonly cursor?: string;
  readonly q?: string;
  readonly from?: string;
  readonly to?: string;
  readonly amount_min?: number;
  readonly amount_max?: number;
  readonly kind?: string;
  readonly source?: string;
  readonly confirmed_by?: string;
  readonly batch_id?: string;
  readonly has_split?: boolean;
  readonly linked?: boolean;
  readonly account_ids?: string[];
  readonly scope_ids?: string[];
  readonly category_ids?: string[];
  readonly subcategory_ids?: string[];
  readonly tag_ids?: string[];
}

const TEXTS = ["q", "from", "to", "kind", "source"] as const;
const AMOUNTS = [["min", "amount_min"], ["max", "amount_max"]] as const;
const FLAGS = [["split", "has_split"], ["linked", "linked"]] as const;
const IDS = [
  ["account", "account_ids"],
  ["scope", "scope_ids"],
  ["category", "category_ids"],
  ["subcategory", "subcategory_ids"],
  ["tag", "tag_ids"],
] as const;

/** Only the filters that hold something are sent. `me` is the id of the signed-in user. */
export function lineQuery(filter: LineFilter, me: string, cursor: string | null, limit: number): LineQuery {
  return {
    limit,
    ...(cursor === null ? {} : { cursor }),
    ...Object.fromEntries(TEXTS.filter((key) => filter[key] !== "").map((key) => [key, filter[key]])),
    ...Object.fromEntries(AMOUNTS.filter(([key]) => filter[key] !== "").map(([key, name]) => [name, Number(filter[key])])),
    ...Object.fromEntries(FLAGS.filter(([key]) => filter[key] !== "").map(([key, name]) => [name, filter[key] === "yes"])),
    ...Object.fromEntries(IDS.filter(([key]) => filter[key] !== "").map(([key, name]) => [name, [filter[key]]])),
    ...(filter.by === "me" ? { confirmed_by: me } : {}),
    ...(filter.import === "" ? {} : { batch_id: filter.import }),
  };
}

/** The spans a person asks for most. */
export const PERIODS = ["all", "month", "last_month", "year", "last_year"] as const;

export type PeriodId = (typeof PERIODS)[number];

/** The first and the last day of a span. `today` is `YYYY-MM-DD`. */
export function periodSpan(id: PeriodId, today: string): { readonly from: string; readonly to: string } {
  const month = today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const spans = {
    all: { from: "", to: "" },
    month: monthDays(month),
    last_month: monthDays(shiftMonth(month, -1)),
    year: { from: `${String(year)}-01-01`, to: `${String(year)}-12-31` },
    last_year: { from: `${String(year - 1)}-01-01`, to: `${String(year - 1)}-12-31` },
  };
  return spans[id];
}

/** The span of these filters, or `other` for days of the person's own. */
export function periodOf({ from, to }: Pick<LineFilter, "from" | "to">, today: string): PeriodId | "other" {
  return PERIODS.find((id) => {
    const span = periodSpan(id, today);
    return span.from === from && span.to === to;
  }) ?? "other";
}
