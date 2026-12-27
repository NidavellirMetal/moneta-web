import type { Client } from "openapi-fetch";

import type { AttestationSummary } from "../domain/attestation.ts";
import { BANDS, pageRows, type Tab } from "../domain/reviewQueue.ts";
import { readCursor } from "../domain/reclassify.ts";
import type { Page } from "../ui/usePages.ts";
import { dataOf, failureOf, firstFailure, isFailure, outcome, parsed, type Failure, type Outcome } from "./outcome.ts";
import {
  applyProposal,
  proposalOf,
  readReviewPage,
  refreshWaits,
  sameDraft,
  type ConfidenceBand,
  type ReviewCard,
  type ReviewPart,
} from "../domain/review.ts";
import { readCatalog, type TxnDetail } from "../domain/txnRead.ts";
import { readHistory } from "../domain/importRead.ts";
import { readScopeKinds, readTxnIds } from "../domain/reviewCard.ts";
import { loadDetail, loadSubcategories, prefillRule, type LedgerActions } from "./ledger.ts";
import { createRule, type RuleSave, type SavedRule } from "./ruleEditor.ts";
import type { paths } from "../generated/schema.ts";
import type { CodedChoice } from "../domain/txnRead.ts";

/** What the confirmation inbox asks the engine to do. */
export interface ReviewActions {
  readonly catalog: () => Promise<ReviewCatalog | Failure>;
  /** One page of a list. The cursor is the one the page before it returned. */
  readonly page: (batchId: string, tab: Tab, cursor: string | null) => Promise<Page<ReviewCard> | Failure>;
  /** Whether the engine is still working out proposals. */
  readonly refreshing: (batchId: string) => Promise<{ readonly waiting: boolean } | Failure>;
  /** Every subcategory of a category, active or not. */
  readonly subcategories: LedgerActions["subcategories"];
  /** The registered line that a new one may repeat. */
  readonly original: (id: string) => Promise<TxnDetail | Failure>;
  /** A rule drafted from a registered line. It is not saved. */
  readonly ruleFrom: (txnId: string) => Promise<{ readonly draft: unknown } | Failure>;
  readonly createRule: (body: RuleSave) => Promise<SavedRule | Failure>;
  /** Return a line that was put aside to its list. */
  readonly reopen: (id: string) => Promise<ConfirmResult>;
  /** `others` are the other pending rows of the card's group. */
  readonly confirm: (card: ReviewCard, others?: readonly ReviewCard[]) => Promise<ConfirmResult>;
  readonly skip: (ids: readonly string[], reason: "duplicate" | "not_ours") => Promise<ConfirmResult>;
  readonly save: (card: ReviewCard) => Promise<Saved | Failure>;
  readonly bulk: (cards: readonly ReviewCard[], summary: AttestationSummary) => Promise<ConfirmResult>;
}

/** A scope, with whether it is shared when the engine says so. */
export interface ScopeChoice extends CodedChoice {
  readonly kind?: "joint" | "personal" | undefined;
}

/** The labels the lines can show. */
export interface ReviewCatalog {
  readonly scopes: readonly ScopeChoice[];
  readonly categories: readonly CodedChoice[];
  /** The account of each import, by the id of the import. */
  readonly accounts: ReadonlyMap<string, string>;
}

/** An edited line as the engine holds it, and the fees that took its labels. */
export interface Saved {
  readonly card: ReviewCard;
  readonly followed: readonly ReviewCard[];
}

/** A registration, or the refusal. A moved hash leaves the proposal on the body. */
export type ConfirmResult = { readonly ok: true; readonly txnIds?: readonly string[] } | Failure;

/** Engine calls for the inbox. Confirm is the only one that registers a line. */
export function reviewActions(api: Client<paths>): ReviewActions {
  return {
    catalog: () => loadCatalog(api),
    page: (batchId, tab, cursor) => loadPage(api, batchId, tab, cursor),
    refreshing: (batchId) => loadRefreshing(api, batchId),
    subcategories: (categoryId) => loadSubcategories(api, categoryId),
    original: (id) => loadDetail(api, id),
    ruleFrom: (txnId) => prefillRule(api, txnId),
    createRule: (body) => createRule(api, body),
    reopen: (id) => reopenRow(api, id),
    confirm: (card, others) => confirmCard(api, card, others),
    skip: (ids, reason) => skipCards(api, ids, reason),
    save: (card) => saveCard(api, card),
    bulk: (cards, summary) => confirmMany(api, cards, summary),
  };
}

async function loadRefreshing(api: Client<paths>, batchId: string): Promise<{ readonly waiting: boolean } | Failure> {
  return parsed(await outcome(api.GET("/api/v1/staging/summary")), (data) => ({ waiting: refreshWaits(data, batchId) }));
}

/** Read the scopes, the categories, and the account of each import. */
export async function loadCatalog(api: Client<paths>): Promise<ReviewCatalog | Failure> {
  const scopes = await outcome(api.GET("/api/v1/scopes", { params: { query: { limit: 200 } } }));
  const categories = await outcome(api.GET("/api/v1/categories", { params: { query: { limit: 200 } } }));
  const accounts = await accountsOf(api);
  const failed = firstFailure(scopes, categories);
  if (failed !== null) {
    return failed;
  }
  if (isFailure(accounts)) {
    return accounts;
  }
  const catalog = readCatalog({ items: [] }, dataOf(scopes), dataOf(categories), { items: [] });
  const kinds = readScopeKinds(dataOf(scopes));
  return { scopes: catalog.scopes.map((scope) => ({ ...scope, kind: kinds.get(scope.id) })), categories: catalog.categories, accounts };
}

/** The account of every import. A line names its import only. */
async function accountsOf(api: Client<paths>): Promise<ReadonlyMap<string, string> | Failure> {
  const found = new Map<string, string>();
  const used = new Set<string>();
  let cursor: string | null = null;
  do {
    const sent: Outcome<unknown> = await outcome(api.GET("/api/v1/imports", { params: { query: { limit: 200, ...(cursor === null ? {} : { cursor }) } } }));
    if (sent.kind !== "ok") {
      return sent;
    }
    for (const row of readHistory(sent.data)) {
      found.set(row.id, row.accountName);
    }
    used.add(cursor ?? "");
    cursor = readCursor(sent.data);
  } while (cursor !== null && !used.has(cursor));
  return found;
}

/** A position in a list: which of its requests, and the cursor of that request. */
interface Position {
  readonly step: number;
  readonly cursor: string;
}

function positionOf(cursor: string | null): Position {
  const [step = "0", ...rest] = (cursor ?? "0|").split("|");
  return { step: Number(step), cursor: rest.join("|") };
}

/**
 * The next page of a list. A pending list asks for one confidence band at a
 * time, and goes on to the next band when one has no line.
 */
export async function loadPage(
  api: Client<paths>,
  batchId: string,
  tab: Tab,
  cursor: string | null,
): Promise<Page<ReviewCard> | Failure> {
  const bands = tab === "aside" ? null : BANDS[tab];
  let at = positionOf(cursor);
  for (;;) {
    const read = await readStep(api, batchId, bands, at);
    if (isFailure(read)) {
      return read;
    }
    if (read.rows.length > 0 || read.next === null) {
      return { rows: read.rows, next: read.next === null ? null : `${String(read.next.step)}|${read.next.cursor}` };
    }
    at = read.next;
  }
}

/** One request of a list, and where the list goes on. */
async function readStep(
  api: Client<paths>,
  batchId: string,
  bands: readonly ConfidenceBand[] | null,
  at: Position,
): Promise<{ readonly rows: readonly ReviewCard[]; readonly next: Position | null } | Failure> {
  const sent = await outcome(api.GET("/api/v1/staging/rows", { params: { query: rowQuery(batchId, bands?.[at.step], at.cursor) } }));
  if (sent.kind !== "ok") {
    return sent;
  }
  const rows = pageRows(readReviewPage(sent.data, bands === null ? "skipped" : "pending"), bands);
  return { rows, next: following(sent.data, at, bands?.length ?? 1) };
}

/**
 * Read a list again, page by page, until every one of `ids` is found or it ends.
 * A person confirms what was on the screen, so it has to be compared first.
 */
export async function readRows(
  read: (cursor: string | null) => Promise<Page<ReviewCard> | Failure>,
  ids: readonly string[],
): Promise<readonly ReviewCard[] | Failure> {
  const wanted = new Set(ids);
  const found: ReviewCard[] = [];
  const used = new Set<string>();
  let cursor: string | null = null;
  do {
    const page: Page<ReviewCard> | Failure = await read(cursor);
    if (isFailure(page)) {
      return page;
    }
    found.push(...page.rows.filter((row) => wanted.delete(row.id)));
    used.add(cursor ?? "");
    cursor = page.next;
  } while (wanted.size > 0 && cursor !== null && !used.has(cursor));
  return found;
}

/** Where the list goes on, or null at its end. A cursor that repeats ends the request (APP-PAGE-001). */
function following(data: unknown, at: Position, steps: number): Position | null {
  const cursor = readCursor(data);
  if (cursor !== null && cursor !== at.cursor) {
    return { step: at.step, cursor };
  }
  return at.step + 1 < steps ? { step: at.step + 1, cursor: "" } : null;
}

export async function reopenRow(api: Client<paths>, id: string): Promise<ConfirmResult> {
  return registered(await outcome(api.POST("/api/v1/staging/rows/{row_id}:reopen", { params: { path: { row_id: id } } })));
}

/** Register one row. The engine also registers the rest of its group. */
export async function confirmCard(
  api: Client<paths>,
  card: ReviewCard,
  others: readonly ReviewCard[] = [],
): Promise<ConfirmResult> {
  return registered(await outcome(api.POST("/api/v1/staging/rows/{row_id}:confirm", {
    params: { path: { row_id: card.id } },
    body: { proposal_hash: card.hash, allocations: drafts(card.parts), ...membersField(others) },
  })));
}

/** The other rows, each with the hash the person was shown. A row decided alone sends no field. */
function membersField(others: readonly ReviewCard[]): { members?: { row_id: string; proposal_hash: string }[] } {
  return others.length === 0 ? {} : { members: others.map((row) => ({ row_id: row.id, proposal_hash: row.hash })) };
}

/** Set a whole confirmation group aside. Nothing is registered. */
export async function skipCards(
  api: Client<paths>,
  ids: readonly string[],
  reason: "duplicate" | "not_ours",
): Promise<ConfirmResult> {
  return registered(await outcome(api.POST("/api/v1/staging/rows:skip", {
    body: { row_ids: [...ids], reason },
  })));
}

/** Register every selected row. The attestation is the summary the dialog showed. */
export async function confirmMany(
  api: Client<paths>,
  cards: readonly ReviewCard[],
  summary: AttestationSummary,
): Promise<ConfirmResult> {
  return registered(await outcome(api.POST("/api/v1/staging:confirm", {
    body: {
      items: cards.map((card) => ({ row_id: card.id, proposal_hash: card.hash })),
      attestation: {
        by_scope: summary.byScope.map((row) => ({
          scope_id: row.scopeId,
          count: row.count,
          total_minor: row.totalMinor,
        })),
        total_count: summary.totalCount,
        total_minor: summary.totalMinor,
      },
    },
  })));
}

/** Store an edited proposal. The row stays in the inbox, and its fees follow. */
export async function saveCard(api: Client<paths>, card: ReviewCard): Promise<Saved | Failure> {
  const sent = await outcome(api.PATCH("/api/v1/staging/rows/{row_id}", {
    params: { path: { row_id: card.id } },
    body: { allocations: drafts(card.parts) },
  }));
  return parsed(sent, savedOf);
}

function savedOf(data: unknown): Saved | null {
  const [card] = readReviewPage({ items: [data] });
  const followed = typeof data === "object" && data !== null && "followed" in data ? data.followed : [];
  return card === undefined ? null : { card, followed: readReviewPage({ items: followed }) };
}

/**
 * Save each row that differs from its `stored` proposal, one at a time, and
 * return the rows as the engine now holds them. `kept` is told of each save.
 * A fee is not saved: the engine relabels it with its purchase, and a save would
 * mark it as edited by a person. The first refusal ends the run, so the caller
 * confirms nothing.
 */
export async function storeEdits(
  save: ReviewActions["save"],
  rows: readonly ReviewCard[],
  stored: readonly ReviewCard[],
  kept: (card: ReviewCard) => void,
): Promise<readonly ReviewCard[] | Failure> {
  const held = new Map(stored.map((card) => [card.id, card]));
  for (const row of rows) {
    const before = held.get(row.id);
    if (row.followsId !== undefined || (before !== undefined && sameDraft(row, before))) {
      continue;
    }
    const saved = await save(row);
    if (isFailure(saved)) {
      return saved;
    }
    for (const card of [saved.card, ...saved.followed]) {
      held.set(card.id, card);
      kept(card);
    }
  }
  return rows.map((row) => held.get(row.id) ?? row);
}

/**
 * The row a refused confirm moved, with its new proposal. The engine names it
 * in `row_id`. Without a name it is `clicked`. Null when the refusal has no
 * proposal or the row is not one of `rows`.
 */
export function movedCard(rows: readonly ReviewCard[], failure: Failure, clicked?: ReviewCard): ReviewCard | null {
  const id = changedRowId(failure.body);
  const card = id === null ? clicked : rows.find((row) => row.id === id);
  return card === undefined ? null : changedCard(card, failure);
}

function changedRowId(problem: unknown): string | null {
  const id = typeof problem === "object" && problem !== null && "row_id" in problem ? problem.row_id : null;
  return typeof id === "string" && id !== "" ? id : null;
}

/** Replace the card when a confirm refusal carries the new proposal. */
export function changedCard(card: ReviewCard, failure: Failure): ReviewCard | null {
  const proposal = proposalOf(failure.body);
  return proposal === null ? null : applyProposal(card, proposal);
}

function registered(sent: Outcome<unknown>): ConfirmResult {
  const failure = failureOf(sent);
  if (failure !== null) {
    return failure;
  }
  const txnIds = readTxnIds(dataOf(sent));
  return txnIds.length === 0 ? { ok: true } : { ok: true, txnIds };
}

function drafts(parts: readonly ReviewPart[]): {
  scope_code: string;
  category_code: string;
  subcategory_code: string | null;
  beneficiary_id: string | null;
  tags: string[];
  amount_minor: number;
  note: string | null;
  source: ReviewPart["source"];
}[] {
  return parts.map((part) => ({
    scope_code: part.scopeCode,
    category_code: part.categoryCode,
    subcategory_code: part.subcategoryCode,
    beneficiary_id: part.beneficiaryId,
    tags: [...part.tags],
    amount_minor: part.amountMinor,
    note: part.note,
    source: part.source,
  }));
}

type RowQuery = { status: string; limit: number; confidence_band?: string; cursor?: string; batch_id?: string };

/** Without a band the list is the one of the lines put aside. */
function rowQuery(batchId: string, band: string | undefined, cursor: string): RowQuery {
  const query: RowQuery = { status: band === undefined ? "skipped" : "pending", limit: 200 };
  if (band !== undefined) {
    query.confidence_band = band;
  }
  if (cursor !== "") {
    query.cursor = cursor;
  }
  if (batchId !== "") {
    query.batch_id = batchId;
  }
  return query;
}
