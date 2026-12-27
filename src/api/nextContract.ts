/**
 * What engine releases after 0.1.0 send and accept, and the vendored contract
 * does not declare. Replace this file with the generated types when the release
 * is pinned. The review page also works with engine 0.1.0. The transactions
 * pages need the next release.
 */

import type { Client } from "openapi-fetch";

import type { paths } from "../generated/schema.ts";
import type { CodedChoice } from "../domain/txnRead.ts";
import type { Totals } from "../ui/usePages.ts";

type Json<Body> = { readonly "application/json": Body };
type Answer = { headers: Record<string, unknown>; content: Json<unknown> };
type Problem = { headers: Record<string, unknown>; content: { readonly "application/problem+json": unknown } };
type Answers = { 200: Answer; default: Problem };

/** Labels for every part of the lines. `tags` replaces, and `add_tags` keeps the ones that are there. */
export interface BulkBody {
  readonly ids: readonly string[];
  readonly scope_code?: string;
  readonly category_code?: string;
  readonly subcategory_code?: string;
  readonly tags?: readonly string[];
  readonly add_tags?: readonly string[];
  readonly attestation?: {
    readonly by_scope: readonly { readonly scope_id: string; readonly count: number; readonly total_minor: number }[];
    readonly total_count: number;
    readonly total_minor: number;
  };
}

/** The routes and the bodies that the vendored contract does not have. */
interface NextPaths {
  "/api/v1/users": {
    get: { parameters: { query?: { limit?: number; cursor?: string } }; responses: Answers };
  };
  "/api/v1/categories/{category_id}/subcategories": {
    get: { parameters: { path: { category_id: string }; query?: { limit?: number; cursor?: string } }; responses: Answers };
  };
  "/api/v1/transactions:bulk-update": {
    post: { requestBody: { content: Json<BulkBody> }; responses: Answers };
  };
  "/api/v1/settings/saved-views": {
    get: { responses: Answers };
    put: { requestBody: { content: Json<{ readonly items: readonly SavedView[] }> }; responses: Answers };
  };
}

/** The same client with the routes of the next contract. */
export function nextApi(api: Client<paths>): Client<NextPaths> {
  return api;
}

/** The body of a cash line that the person registers although an equal one is there. */
export function withDuplicate<Body extends object>(body: Body): Body & { readonly allow_duplicate: true } {
  return { ...body, allow_duplicate: true };
}

/** A subcategory of one category. */
export interface Subcategory extends CodedChoice {
  readonly categoryId: string;
}

/** One page of subcategories, or null for a body that is not one. */
export function readSubcategories(body: unknown): { readonly rows: readonly Subcategory[]; readonly next: string | null } | null {
  const items = field(body, "items");
  if (!Array.isArray(items)) {
    return null;
  }
  return { rows: items.flatMap(subcategoryOf), next: words(field(body, "next_cursor")) || null };
}

function subcategoryOf(value: unknown): Subcategory[] {
  const id = words(field(value, "id"));
  const code = words(field(value, "code"));
  const label = field(value, "label");
  return id === "" || code === "" ? [] : [{
    id,
    code,
    categoryId: words(field(value, "category_id")),
    label: { pt: words(field(label, "pt-PT")), en: words(field(label, "en")) },
    active: field(value, "active") !== false,
  }];
}

/** A name for the filters of a list. */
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

/** `count` and `total_minor` of the transactions list, or null without them. */
export function readTotals(body: unknown): Totals | null {
  const lines = field(body, "count");
  const totalMinor = field(body, "total_minor");
  return whole(lines) && whole(totalMinor) ? { count: lines, totalMinor } : null;
}

/** One other row of a confirmation group, with the hash the person was shown. */
interface GroupMember {
  readonly row_id: string;
  readonly proposal_hash: string;
}

/** `members` of `:confirm`. A row decided alone sends no field. */
export function membersField(others: readonly { readonly id: string; readonly hash: string }[]): { members?: GroupMember[] } {
  return others.length === 0 ? {} : { members: others.map((row) => ({ row_id: row.id, proposal_hash: row.hash })) };
}

/** `row_id` of `proposal_changed`, the row that moved, or null. */
export function changedRowId(problem: unknown): string | null {
  const id = field(problem, "row_id");
  return typeof id === "string" && id !== "" ? id : null;
}

/** What a revert changed outside the file it removed. */
export interface Reverted {
  readonly unlinked: number;
  readonly reopened: number;
}

/** `unlinked_count` and `reopened_count` of a revert. */
export function revertCounts(body: unknown): Reverted {
  return { unlinked: count(field(body, "unlinked_count")), reopened: count(field(body, "reopened_count")) };
}

function count(value: unknown): number {
  return whole(value) && value > 0 ? value : 0;
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function words(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value))[key] : undefined;
}
