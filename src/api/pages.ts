import { readCursor } from "../domain/reclassify.ts";
import type { Outcome } from "./outcome.ts";

interface PageQuery {
  readonly limit: number;
  readonly cursor?: string;
}

/** The most rows that the engine puts on a page. */
const MOST = 200;

/**
 * Read a list to its end, page after page, as one body. A cursor that was used
 * before ends it (APP-PAGE-001). A refused page refuses the list, because a
 * part of it would look like the whole.
 */
export async function everyPage(read: (query: PageQuery) => Promise<Outcome<unknown>>): Promise<Outcome<unknown>> {
  const items: unknown[] = [];
  const used = new Set<string>();
  let cursor: string | null = null;
  do {
    const sent: Outcome<unknown> = await read({ limit: MOST, ...(cursor === null ? {} : { cursor }) });
    if (sent.kind !== "ok" || !isList(sent.data)) {
      return sent;
    }
    items.push(...sent.data.items);
    used.add(cursor ?? "");
    cursor = readCursor(sent.data);
  } while (cursor !== null && !used.has(cursor));
  return { kind: "ok", status: 200, data: { items } };
}

function isList(value: unknown): value is { readonly items: readonly unknown[] } {
  return typeof value === "object" && value !== null && "items" in value && Array.isArray(value.items);
}
