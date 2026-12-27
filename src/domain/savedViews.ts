/** The names a person gives to the filters of a list. Pure. */

export interface SavedView {
  readonly name: string;
  readonly page: string;
  /** Without the question mark. */
  readonly query: string;
}

/** Every saved view of the person, or null for a body that is not a list of them. */
export function readViews(body: unknown): { readonly rows: readonly SavedView[] } | null {
  const items = field(body, "items");
  return Array.isArray(items)
    ? { rows: items.map((item) => ({ name: words(field(item, "name")), page: words(field(item, "page")), query: words(field(item, "query")) })) }
    : null;
}

function words(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value))[key] : undefined;
}
