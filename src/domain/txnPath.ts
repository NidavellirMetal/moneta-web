import { monthDays } from "./period.ts";

/** Path without a query string. */
export function barePath(path: string): string {
  const mark = path.indexOf("?");
  if (mark < 0) {
    return path;
  }
  return path.slice(0, mark);
}

/** The open line, or null on the list. */
export function txnId(path: string): string | null {
  const bare = barePath(path);
  const prefix = "/transactions/";
  if (!bare.startsWith(prefix)) {
    return null;
  }
  const id = bare.slice(prefix.length);
  if (id.length === 0 || id.includes("/")) {
    return null;
  }
  return id;
}

function queryValue(path: string, key: string): string {
  const mark = path.indexOf("?");
  if (mark < 0) {
    return "";
  }
  return new URLSearchParams(path.slice(mark)).get(key) ?? "";
}

/** What the list is asked for. An empty text asks for everything. */
export interface LineFilter {
  readonly q: string;
  readonly categoryId: string;
  /** The first and the last value date, `YYYY-MM-DD`. */
  readonly from: string;
  readonly to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The filters of the list address. The engine would refuse a date that is not a day. */
export function txnFilter(path: string): LineFilter {
  const day = (key: string) => DAY.test(queryValue(path, key)) ? queryValue(path, key) : "";
  return { q: queryValue(path, "q"), categoryId: queryValue(path, "category"), from: day("from"), to: day("to") };
}

/** The lines of one month, and of one category when its id is known. */
export function monthLinesHref(month: string, categoryId: string | undefined): string {
  const { from, to } = monthDays(month);
  const query = new URLSearchParams({ from, to, ...(categoryId === undefined ? {} : { category: categoryId }) });
  return `${listPath()}?${query.toString()}`;
}

/** The registered-line list, without a query. */
export function listPath(): string {
  return "/transactions";
}

/** The list href for a text filter. */
export function txnHref(query: string): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return listPath();
  }
  return `/transactions?q=${encodeURIComponent(trimmed)}`;
}
