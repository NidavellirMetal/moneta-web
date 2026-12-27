/** The three lists of the Review page, and what one visit changed in them. Pure. */

import { canConfirm, heads, sameDraft, type ConfidenceBand, type ReviewCard } from "./review.ts";

export type Tab = "high" | "decide" | "aside";

/** The order the person works through them. */
export const TABS: readonly Tab[] = ["high", "decide", "aside"];

/** The bands of a pending list, one request each, in the order they are shown. */
export const BANDS: Readonly<Record<Exclude<Tab, "aside">, readonly ConfidenceBand[]>> = {
  high: ["high"],
  decide: ["medium", "low"],
};

/** The list named in the address, or null. */
export function tabOf(path: string): Tab | null {
  const value = new URLSearchParams(path.split("?")[1] ?? "").get("tab");
  return TABS.find((tab) => tab === value) ?? null;
}

/** The address of a list. The import stays chosen. */
export function tabHref(batch: string, tab: Tab): string {
  const params = new URLSearchParams(batch === "" ? {} : { batch });
  params.set("tab", tab);
  return `/review?${params.toString()}`;
}

/** The purchase of a group, or its first row when the page holds no purchase. */
function headOf(cards: readonly ReviewCard[], card: ReviewCard): ReviewCard {
  return cards.find((item) => item.id === card.groupId) ?? cards.find((item) => item.groupId !== null && item.groupId === card.groupId) ?? card;
}

/** The rows of each group together, its purchase first. */
function grouped(cards: readonly ReviewCard[]): readonly (readonly ReviewCard[])[] {
  return heads(cards).map((first) => {
    const head = headOf(cards, first);
    const rest = head.groupId === null ? [] : cards.filter((item) => item.groupId === head.groupId && item.id !== head.id);
    return [head, ...rest];
  });
}

/**
 * One page as it is shown: newest first inside the page, a group under its
 * purchase. The engine adds missing group members to any page, so a group whose
 * purchase belongs to another list is left to that list.
 */
export function pageRows(cards: readonly ReviewCard[], bands: readonly ConfidenceBand[] | null): readonly ReviewCard[] {
  return grouped(cards)
    .filter(([head]) => bands === null || head === undefined || head.band === "" || bands.includes(head.band))
    .toSorted(([left], [right]) => (right?.valueDate ?? "").localeCompare(left?.valueDate ?? ""))
    .flat();
}

/** What this visit changed, on top of the pages that were read. */
export interface Visit {
  /** Rows the engine holds differently now: saved, or sent back by a refusal. */
  readonly held: ReadonlyMap<string, ReviewCard>;
  /** Rows the person edited and has not saved. */
  readonly drafts: ReadonlyMap<string, ReviewCard>;
  /** Rows that left their list: registered, put aside, or restored. */
  readonly gone: ReadonlySet<string>;
}

export const NEW_VISIT: Visit = { held: new Map(), drafts: new Map(), gone: new Set() };

export type VisitEvent =
  | { readonly type: "edit"; readonly card: ReviewCard }
  | { readonly type: "keep"; readonly card: ReviewCard }
  | { readonly type: "revert"; readonly ids: readonly string[] }
  | { readonly type: "leave"; readonly ids: readonly string[] }
  | { readonly type: "return"; readonly ids: readonly string[] }
  /** The rows were read again, so what was kept of them is old. */
  | { readonly type: "fresh" }
  | { readonly type: "reset" };

export function reduceVisit(visit: Visit, event: VisitEvent): Visit {
  if (event.type === "edit") {
    return { ...visit, drafts: new Map(visit.drafts).set(event.card.id, event.card) };
  }
  if (event.type === "keep") {
    const drafts = new Map(visit.drafts);
    drafts.delete(event.card.id);
    return { ...visit, drafts, held: new Map(visit.held).set(event.card.id, event.card) };
  }
  if (event.type === "revert") {
    return { ...visit, drafts: new Map([...visit.drafts].filter(([id]) => !event.ids.includes(id))) };
  }
  if (event.type === "fresh") {
    return { ...visit, held: new Map() };
  }
  return event.type === "reset" ? NEW_VISIT : move(visit, event);
}

function move(visit: Visit, event: Extract<VisitEvent, { type: "leave" | "return" }>): Visit {
  const gone = new Set(visit.gone);
  for (const id of event.ids) {
    if (event.type === "leave") {
      gone.add(id);
    } else {
      gone.delete(id);
    }
  }
  return { ...visit, gone };
}

export interface Listed {
  /** The rows as the engine holds them, to tell which drafts were edited. */
  readonly stored: readonly ReviewCard[];
  /** The rows as they are on screen. */
  readonly cards: readonly ReviewCard[];
}

/** The loaded pages with this visit applied. A row that two pages brought counts once. */
export function listed(rows: readonly ReviewCard[], visit: Visit): Listed {
  const seen = new Set<string>();
  const stored: ReviewCard[] = [];
  for (const row of rows) {
    if (!seen.has(row.id) && !visit.gone.has(row.id)) {
      seen.add(row.id);
      stored.push(visit.held.get(row.id) ?? row);
    }
  }
  return { stored, cards: stored.map((row) => visit.drafts.get(row.id) ?? row) };
}

/**
 * A line that cannot be confirmed from the table: a possible duplicate, a scope
 * that is only the default of the account, an edit that is not saved, or a line
 * that is not complete.
 */
export function needsThought(card: ReviewCard, stored: readonly ReviewCard[]): boolean {
  const before = stored.find((item) => item.id === card.id);
  const edited = before !== undefined && !sameDraft(card, before);
  return edited || card.duplicateOf !== null || card.defaultScope || !canConfirm(card);
}

/** The most lines one confirmation takes. */
export const BULK_LIMIT = 200;

/** The purchases to tick for "select this list". A group is never cut. */
export function selectList(cards: readonly ReviewCard[], eligible: (card: ReviewCard) => boolean): ReadonlySet<string> {
  const chosen = new Set<string>();
  let lines = 0;
  for (const members of grouped(cards)) {
    const [head] = members;
    if (head !== undefined && members.every(eligible) && lines + members.length <= BULK_LIMIT) {
      chosen.add(head.id);
      lines += members.length;
    }
  }
  return chosen;
}

export interface TableRow {
  readonly head: ReviewCard;
  /** The fees and other lines decided with it. */
  readonly members: readonly ReviewCard[];
}

/** One table line for each group. */
export function tableRows(cards: readonly ReviewCard[]): readonly TableRow[] {
  return grouped(cards).flatMap(([head, ...members]) => head === undefined ? [] : [{ head, members }]);
}

export type Grouping = "label" | "date";

/** The label a line is grouped under, from the proposal the engine holds. */
export function labelKey(card: ReviewCard): { readonly scope: string; readonly category: string } | null {
  const [part, ...others] = card.parts;
  return part === undefined || others.length > 0 ? null : { scope: part.scopeCode, category: part.categoryCode };
}
