/** Readers for a body that the engine sent. A value of another type is an empty one. */

export type Row = Readonly<Record<string, unknown>>;

/** An object, or null. */
export function record(value: unknown): Row | null {
  return typeof value !== "object" || value === null || Array.isArray(value) ? null : Object.fromEntries(Object.entries(value));
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A whole number, or null. */
export function num(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

/** The rows that can be read. A broken one is left out. */
export function listed<T>(rows: readonly unknown[], read: (row: Row) => T | null): readonly T[] {
  return rows.flatMap((item) => {
    const row = record(item);
    const found = row === null ? null : read(row);
    return found === null ? [] : [found];
  });
}
