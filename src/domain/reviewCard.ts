/** What the review card reads and the keys it answers to. Pure. */

import { labelText, type Bilingual } from "./txnRead.ts";
import type { Shortcut } from "./shortcuts.ts";
import type { Locale } from "./format.ts";
import type { ReviewCard, ReviewPart } from "./review.ts";
import type { SplitRow, SplitState } from "./split.ts";

export type CardCommand =
  | "confirm"
  | "category"
  | "split"
  | "duplicate"
  | "not_ours"
  | "prev"
  | "next"
  | "undo"
  | `pick${string}`
  | `scope${string}`;

/** The keys of the card, one for each suggestion and for each scope in the order shown. */
export function cardKeys(scopes: number, guesses: number): readonly Shortcut<CardCommand>[] {
  return [
    { command: "confirm", key: "Enter" },
    ...Array.from({ length: guesses }, (_, index): Shortcut<CardCommand> => (
      { command: `pick${String(index)}` as CardCommand, code: `Digit${String(index + 1)}` }
    )),
    ...Array.from({ length: Math.min(scopes, 9) }, (_, index): Shortcut<CardCommand> => (
      { command: `scope${String(index)}` as CardCommand, code: `Digit${String(index + 1)}`, shift: true }
    )),
    { command: "category", key: "e" },
    { command: "split", key: "s" },
    { command: "duplicate", key: "d" },
    { command: "not_ours", key: "x" },
    { command: "prev", key: "ArrowLeft" },
    { command: "next", key: "ArrowRight" },
    { command: "undo", key: "u" },
  ];
}

/** Keys that are not a character, which stay when the person turns the others off (WCAG 2.1.4). */
const NAMED = new Set(["Enter", "ArrowLeft", "ArrowRight"]);

export function allowedKeys(table: readonly Shortcut<CardCommand>[], on: boolean): readonly Shortcut<CardCommand>[] {
  return on ? table : table.filter((item) => item.key !== undefined && NAMED.has(item.key));
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

/** Whether each scope is shared, by id. */
export function readScopeKinds(value: unknown): ReadonlyMap<string, "joint" | "personal"> {
  const items = record(value).items;
  const found = new Map<string, "joint" | "personal">();
  for (const item of Array.isArray(items) ? items : []) {
    const { id, kind } = record(item);
    if (typeof id === "string" && (kind === "joint" || kind === "personal")) {
      found.set(id, kind);
    }
  }
  return found;
}

/** The lines a confirmation registered. */
export function readTxnIds(value: unknown): readonly string[] {
  const ids = record(value).txn_ids;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

/** The scope and category of each part, as words. */
export function labelsOf(
  card: ReviewCard,
  scopes: readonly { readonly code: string; readonly label: Bilingual }[],
  categories: readonly { readonly code: string; readonly label: Bilingual }[],
  locale: Locale,
): string {
  const name = (choices: typeof scopes, code: string) => {
    const found = choices.find((choice) => choice.code === code);
    return found === undefined ? code : labelText(found.label, locale);
  };
  return card.parts.map((part) => `${name(scopes, part.scopeCode)} · ${name(categories, part.categoryCode)}`).join(", ");
}

/** The split editor's state for a proposal. It holds codes where the editor holds ids. */
export function splitOf(card: ReviewCard): SplitState {
  return {
    total: card.amountMinor,
    nextKey: card.parts.length,
    mode: "amount",
    rows: card.parts.map((part, index) => ({
      key: `p${String(index)}`,
      amountMinor: part.amountMinor,
      scopeId: part.scopeCode,
      categoryId: part.categoryCode,
      subcategoryId: part.subcategoryCode,
      beneficiaryId: part.beneficiaryId,
      tagNames: part.tags,
      tagsKnown: true,
      note: part.note ?? "",
      source: part.source,
      percent: 0,
    })),
  };
}

/**
 * The parts to keep for edited rows. A row the person changed is theirs, so its
 * source is manual, and it keeps what the editor does not show.
 */
export function partsOf(card: ReviewCard, rows: readonly SplitRow[]): readonly ReviewPart[] {
  return rows.map((row) => partOf(card.parts[Number(row.key.slice(1))], row));
}

function partOf(before: ReviewPart | undefined, row: SplitRow): ReviewPart {
  if (before === undefined) {
    return edited(row, null, null, [], null);
  }
  const same = before.scopeCode === row.scopeId && before.categoryCode === row.categoryId && before.amountMinor === row.amountMinor;
  if (same) {
    return before;
  }
  const subcategory = before.categoryCode === row.categoryId ? before.subcategoryCode : null;
  return edited(row, subcategory, before.beneficiaryId, before.tags, before.note);
}

function edited(
  row: SplitRow,
  subcategoryCode: string | null,
  beneficiaryId: string | null,
  tags: readonly string[],
  note: string | null,
): ReviewPart {
  return {
    scopeCode: row.scopeId,
    categoryCode: row.categoryId,
    subcategoryCode,
    beneficiaryId,
    tags,
    amountMinor: row.amountMinor,
    note,
    source: "manual",
  };
}
