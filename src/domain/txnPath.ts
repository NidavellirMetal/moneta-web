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
