/** The same label for many lines. Pure. */

import type { components } from "../generated/schema.ts";
import type { ScopeTotal } from "./split.ts";
import { codeOf, type PartLabels } from "./txnDraft.ts";
import type { TxnCatalog, TxnPart, TxnRow } from "./txnRead.ts";

/** Labels for every part of the lines. `tags` replaces, and `add_tags` keeps the ones that are there. */
export type BulkBody = components["schemas"]["BulkUpdate"];

/** The most lines that the engine changes at once. */
export const MOST_LINES = 500;

/** One label for many lines. The ids are those of the engine, and tags go by name. */
export type LabelEdit =
  | { readonly kind: "scope"; readonly scopeId: string }
  | { readonly kind: "category"; readonly categoryId: string; readonly subcategoryId: string | null }
  | { readonly kind: "tags"; readonly names: readonly string[]; readonly add: boolean };

/** Which lines an edit changes, and what is sent for them. */
export interface BulkPlan {
  /** The lines that change. */
  readonly rows: readonly TxnRow[];
  /** Lines with several parts. One label for all of them would lose the split. */
  readonly split: number;
  /** Lines that have the label already. */
  readonly same: number;
  readonly totalMinor: number;
  /** The scopes that the lines leave. */
  readonly from: readonly ScopeTotal[];
}

/** The lines that an edit changes. */
export function planOf(rows: readonly TxnRow[], edit: LabelEdit, catalog: TxnCatalog): BulkPlan {
  const whole = rows.filter((row) => row.allocations.length === 1);
  const changed = whole.filter((row) => row.allocations.some((part) => !hasLabel(part, edit, catalog)));
  return {
    rows: changed,
    split: rows.length - whole.length,
    same: whole.length - changed.length,
    totalMinor: changed.reduce((sum, row) => sum + row.amountMinor, 0),
    from: totalsOf(changed),
  };
}

function totalsOf(rows: readonly TxnRow[]): readonly ScopeTotal[] {
  const found = new Map<string, { count: number; totalMinor: number }>();
  for (const row of rows) {
    const scopeId = row.allocations[0]?.scopeId ?? "";
    const bucket = found.get(scopeId) ?? { count: 0, totalMinor: 0 };
    found.set(scopeId, { count: bucket.count + 1, totalMinor: bucket.totalMinor + row.amountMinor });
  }
  return [...found].map(([scopeId, bucket]) => ({ scopeId, ...bucket }));
}

function hasLabel(part: TxnPart, edit: LabelEdit, catalog: TxnCatalog): boolean {
  switch (edit.kind) {
    case "scope":
      return part.scopeId === edit.scopeId;
    case "category":
      return part.categoryId === edit.categoryId && part.subcategoryId === edit.subcategoryId;
    case "tags": {
      const ids = tagIds(edit.names, catalog);
      return ids.every((id) => part.tagIds.includes(id)) && (edit.add || part.tagIds.length === ids.length);
    }
  }
}

function tagIds(names: readonly string[], catalog: TxnCatalog): readonly string[] {
  return catalog.tags.filter((tag) => names.includes(tag.name)).map((tag) => tag.id);
}

/** The request, or null while a label is missing. */
export function bulkBody(plan: BulkPlan, edit: LabelEdit, labels: PartLabels): BulkBody | null {
  const ids = plan.rows.map((row) => row.id);
  switch (edit.kind) {
    case "tags":
      return tagsBody(ids, edit.names, edit.add);
    case "scope":
      return scopeBody(ids, plan.totalMinor, edit.scopeId, labels);
    case "category":
      return categoryBody(ids, edit.categoryId, edit.subcategoryId, labels);
  }
}

function tagsBody(ids: string[], names: readonly string[], add: boolean): BulkBody | null {
  if (add) {
    return names.length === 0 ? null : { ids, add_tags: [...names] };
  }
  return { ids, tags: [...names] };
}

function scopeBody(ids: string[], totalMinor: number, scopeId: string, labels: PartLabels): BulkBody | null {
  const code = codeOf(labels.scopes, scopeId);
  return code === null ? null : {
    ids,
    scope_code: code,
    attestation: {
      by_scope: [{ scope_id: scopeId, count: ids.length, total_minor: totalMinor }],
      total_count: ids.length,
      total_minor: totalMinor,
    },
  };
}

function categoryBody(ids: string[], categoryId: string, subcategoryId: string | null, labels: PartLabels): BulkBody | null {
  const category = codeOf(labels.categories, categoryId);
  const subcategory = subcategoryId === null ? null : codeOf(labels.subcategories, subcategoryId);
  if (category === null || (subcategoryId !== null && subcategory === null)) {
    return null;
  }
  return { ids, category_code: category, ...(subcategory === null ? {} : { subcategory_code: subcategory }) };
}

/** A line as it is after the edit, because the engine answers with a number only. */
export function relabeled(row: TxnRow, edit: LabelEdit, catalog: TxnCatalog): TxnRow {
  return { ...row, allocations: row.allocations.map((part) => ({ ...part, ...patchOf(part, edit, catalog) })) };
}

function patchOf(part: TxnPart, edit: LabelEdit, catalog: TxnCatalog): Partial<TxnPart> {
  switch (edit.kind) {
    case "scope":
      return { scopeId: edit.scopeId };
    case "category":
      return { categoryId: edit.categoryId, subcategoryId: edit.subcategoryId };
    case "tags": {
      const ids = tagIds(edit.names, catalog);
      return { tagIds: edit.add ? [...new Set([...part.tagIds, ...ids])] : ids };
    }
  }
}
