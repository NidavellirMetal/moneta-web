import type { SplitState } from "./split.ts";

/** A registered line on the list, with its parts. */
export interface TxnRow {
  readonly id: string;
  readonly accountId: string;
  readonly valueDate: string;
  readonly description: string;
  readonly merchantKey: string;
  readonly txnType: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly confirmedAt: string;
  /** The id of the person who confirmed it. */
  readonly confirmedBy: string;
  readonly notes: string;
  /** Another line is linked to it. */
  readonly linked: boolean;
  readonly allocations: readonly TxnPart[];
}

/** One part as the engine returns it. Tags are ids. */
export interface TxnPart {
  readonly id: string;
  readonly amountMinor: number;
  readonly scopeId: string;
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  readonly beneficiaryId: string | null;
  readonly note: string;
  readonly source: string;
  readonly tagIds: readonly string[];
}

/** What one line is to another. */
export const LINK_TYPES = ["fx_fee", "refund", "card_settlement", "cash_withdrawal"] as const;

export type LinkType = (typeof LINK_TYPES)[number];

/** A link between two lines, one of them the open one. */
export interface TxnLinkView {
  readonly id: string;
  readonly linkType: string;
  readonly fromId: string;
  readonly toId: string;
}

/** One audit row. The diff stays on the server. */
export interface TxnAudit {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  /** The id of the person, or an empty text for the engine itself. */
  readonly userId: string;
}

/** A registered line opened in the drawer. */
export interface TxnDetail extends TxnRow {
  readonly bookingDate: string;
  readonly links: readonly TxnLinkView[];
  readonly audit: readonly TxnAudit[];
}

/** A bilingual taxonomy label. */
export interface Bilingual {
  readonly pt: string;
  readonly en: string;
}

/** A scope or a category the editor can name. */
export interface CodedChoice {
  readonly id: string;
  readonly code: string;
  readonly label: Bilingual;
  /** False for one that is kept for old lines and is not offered. */
  readonly active?: boolean | undefined;
}

/** A subcategory of one category. */
export interface Subcategory extends CodedChoice {
  readonly categoryId: string;
}

/** A tag named for the allocation body. */
export interface TagChoice {
  readonly id: string;
  readonly name: string;
}

/** An account or a member, by name. */
interface Named {
  readonly id: string;
  readonly name: string;
}

/** Lookups the list and the editor share. */
export interface TxnCatalog {
  readonly accounts: readonly Named[];
  readonly scopes: readonly CodedChoice[];
  readonly categories: readonly CodedChoice[];
  readonly tags: readonly TagChoice[];
  /** The people a part can be for. */
  readonly members?: readonly Named[] | undefined;
  /** The people who sign in. */
  readonly users?: readonly Named[] | undefined;
}

/** One page of registered lines. */
export interface TxnPage {
  readonly items: readonly TxnRow[];
  readonly nextCursor: string | null;
}

/** Where the labels of a part can come from. */
export const PART_SOURCES = ["rule", "history", "model", "manual", "legacy", "inherited", "template"] as const;

export type PartSource = (typeof PART_SOURCES)[number];

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return 0;
  }
  return value;
}

function rows(value: unknown): readonly Record<string, unknown>[] {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return [];
  }
  const found: Record<string, unknown>[] = [];
  for (const item of body.items) {
    const row = record(item);
    if (row !== null && typeof row.id === "string" && row.id.length > 0) {
      found.push(row);
    }
  }
  return found;
}

function bilingual(value: unknown): Bilingual {
  const body = record(value);
  return { pt: text(body?.["pt-PT"]), en: text(body?.en) };
}

/** The label for the active locale. English falls back to Portuguese. */
export function labelText(label: Bilingual, locale: "pt-PT" | "en"): string {
  if (locale === "en" && label.en.length > 0) {
    return label.en;
  }
  return label.pt;
}

/** A list page. Rows without an id are dropped. */
export function readTxnPage(value: unknown): TxnPage {
  const body = record(value);
  return {
    items: rows(value).map(lineOf),
    nextCursor: body === null ? null : text(body.next_cursor) || null,
  };
}

/** What a row of the list and the detail share. */
function lineOf(row: Record<string, unknown>): TxnRow {
  return {
    id: text(row.id),
    accountId: text(row.account_id),
    valueDate: text(row.value_date),
    description: text(row.description),
    merchantKey: text(row.merchant_key),
    txnType: text(row.txn_type),
    amountMinor: num(row.amount_minor),
    currency: text(row.currency),
    confirmedAt: text(row.confirmed_at),
    confirmedBy: text(row.confirmed_by),
    notes: text(row.notes),
    linked: row.linked === true,
    allocations: parts(row.allocations),
  };
}

/** A detail document, or null when the id is missing. */
export function readTxnDetail(value: unknown): TxnDetail | null {
  const body = record(value);
  if (body === null || typeof body.id !== "string" || body.id.length === 0) {
    return null;
  }
  return {
    ...lineOf(body),
    bookingDate: text(body.booking_date),
    links: links(body.links),
    audit: audits(body.audit),
  };
}

/** Accounts, scopes, categories, tags, members, and users. */
export function readCatalog(
  accounts: unknown,
  scopes: unknown,
  categories: unknown,
  tags: unknown,
  members: unknown = null,
  users: unknown = null,
): TxnCatalog {
  return {
    accounts: rows(accounts).map((row) => ({ id: text(row.id), name: text(row.name) })),
    members: people(members),
    users: people(users),
    scopes: coded(scopes),
    categories: coded(categories),
    tags: rows(tags).map((row) => ({ id: text(row.id), name: text(row.name) })),
  };
}

/** One page of subcategories, or null for a body that is not one. */
export function readSubcategories(value: unknown): { readonly rows: readonly Subcategory[]; readonly next: string | null } | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  const found = rows(value).filter((row) => text(row.code) !== "");
  return { rows: found.map((row) => ({ ...codedChoice(row), categoryId: text(row.category_id) })), next: text(body.next_cursor) || null };
}

/** `count` and `total_minor` of the whole filtered list, or null without them. */
export function readTotals(value: unknown): { readonly count: number; readonly totalMinor: number } | null {
  const body = record(value);
  return whole(body?.count) && whole(body.total_minor) ? { count: body.count, totalMinor: body.total_minor } : null;
}

function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function people(value: unknown): readonly Named[] {
  return rows(value).map((row) => ({ id: text(row.id), name: text(row.display_name) }));
}

/** Editor state from a detail. Keys are the part ids. */
export function splitFrom(detail: TxnDetail, tagNames: ReadonlyMap<string, string>): SplitState {
  return {
    total: detail.amountMinor,
    nextKey: detail.allocations.length,
    mode: "amount",
    rows: detail.allocations.map((part) => ({
      key: part.id,
      amountMinor: part.amountMinor,
      scopeId: part.scopeId,
      categoryId: part.categoryId,
      subcategoryId: part.subcategoryId,
      beneficiaryId: part.beneficiaryId,
      tagNames: namesFor(part.tagIds, tagNames).names,
      tagsKnown: namesFor(part.tagIds, tagNames).known,
      note: part.note,
      source: part.source,
      percent: 0,
    })),
  };
}

/** Keep a known source. Anything else is recorded as a manual edit. */
export function partSource(value: string): PartSource {
  for (const source of PART_SOURCES) {
    if (source === value) {
      return source;
    }
  }
  return "manual";
}

function coded(value: unknown): readonly CodedChoice[] {
  return rows(value).map(codedChoice);
}

function codedChoice(row: Record<string, unknown>): CodedChoice {
  return { id: text(row.id), code: text(row.code), label: bilingual(row.label), active: row.active !== false };
}

function parts(value: unknown): readonly TxnPart[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: TxnPart[] = [];
  for (const item of value) {
    const row = record(item);
    if (row !== null && typeof row.id === "string") {
      found.push(part(row));
    }
  }
  return found;
}

function part(row: Record<string, unknown>): TxnPart {
  return {
    id: text(row.id),
    amountMinor: num(row.amount_minor),
    scopeId: text(row.scope_id),
    categoryId: text(row.category_id),
    subcategoryId: text(row.subcategory_id) || null,
    beneficiaryId: text(row.beneficiary_id) || null,
    note: text(row.note),
    source: text(row.source),
    tagIds: strings(row.tags),
  };
}

function links(value: unknown): readonly TxnLinkView[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: TxnLinkView[] = [];
  for (const item of value) {
    const row = record(item);
    if (row !== null && typeof row.id === "string") {
      found.push({ id: text(row.id), linkType: text(row.link_type), fromId: text(row.from_txn_id), toId: text(row.to_txn_id) });
    }
  }
  return found;
}

function audits(value: unknown): readonly TxnAudit[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: TxnAudit[] = [];
  for (const item of value) {
    const row = record(item);
    if (row !== null) {
      found.push({ id: typeof row.id === "number" ? String(row.id) : text(row.id), at: text(row.at), action: text(row.action), userId: text(row.user_id) });
    }
  }
  return found;
}

function strings(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: string[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      found.push(item);
    }
  }
  return found;
}

function namesFor(
  ids: readonly string[],
  tagNames: ReadonlyMap<string, string>,
): { readonly names: readonly string[]; readonly known: boolean } {
  const names: string[] = [];
  let known = true;
  for (const id of ids) {
    const name = tagNames.get(id);
    if (name === undefined) {
      known = false;
    } else {
      names.push(name);
    }
  }
  return { names, known };
}
