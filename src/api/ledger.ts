import type { Client } from "openapi-fetch";

import { dataOf, firstFailure, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import { everyPage } from "./pages.ts";
import { templateActions, type TemplateActions } from "./templates.ts";
import { viewActions, type ViewActions } from "./views.ts";
import { readExplain, ruleWasOverridden, type ExplainTrace } from "../domain/explain.ts";
import type { BulkBody } from "../domain/bulk.ts";
import type { AllocationSave } from "../domain/txnDraft.ts";
import type { LineQuery } from "../domain/filters.ts";
import { readCatalog, readSubcategories, readTotals, readTxnDetail, readTxnPage, type LinkType, type Subcategory, type TxnCatalog, type TxnDetail, type TxnRow } from "../domain/txnRead.ts";
import { readFindings } from "../domain/workbench.ts";
import type { paths } from "../generated/schema.ts";
import type { Page } from "../ui/usePages.ts";

export interface ExplainView {
  readonly trace: ExplainTrace;
  readonly override: boolean;
}

/** A link goes from the line that depends, such as a fee or a refund, to the one it belongs to. */
export interface NewLink {
  readonly fromId: string;
  readonly toId: string;
  readonly linkType: LinkType;
}

/** What the transactions page asks the engine to do. None of these register an import. */
export interface LedgerActions {
  readonly catalog: () => Promise<TxnCatalog | Failure>;
  readonly lines: (query: LineQuery) => Promise<Page<TxnRow> | Failure>;
  /** Every subcategory of a category, active or not. */
  readonly subcategories: (categoryId: string) => Promise<{ readonly rows: readonly Subcategory[] } | Failure>;
  readonly detail: (id: string) => Promise<TxnDetail | Failure>;
  readonly save: (id: string, body: AllocationSave & { readonly ok: true }) => Promise<TxnDetail | Failure>;
  /** Put labels on every part of many lines. */
  readonly bulk: (body: BulkBody) => Promise<{ readonly updated: true } | Failure>;
  /** Replace the note. Null removes it. */
  readonly note: (id: string, notes: string | null) => Promise<TxnDetail | Failure>;
  readonly link: (link: NewLink) => Promise<{ readonly linked: true } | Failure>;
  readonly unlink: (id: string, linkId: string) => Promise<{ readonly linked: false } | Failure>;
  readonly templates: TemplateActions;
  readonly views: ViewActions;
  readonly explain: (id: string) => Promise<ExplainView | Failure>;
  readonly prefill: (id: string) => Promise<{ readonly draft: unknown } | Failure>;
}

/** Engine calls for the registered-line list and its split. */
export function ledgerActions(api: Client<paths>): LedgerActions {
  return {
    catalog: () => loadCatalog(api),
    lines: (query) => loadLines(api, query),
    subcategories: (categoryId) => loadSubcategories(api, categoryId),
    detail: (id) => loadDetail(api, id),
    save: (id, body) => saveAllocations(api, id, body),
    bulk: (body) => bulkUpdate(api, body),
    note: (id, notes) => saveNote(api, id, notes),
    link: (link) => addLink(api, link),
    unlink: (id, linkId) => removeLink(api, id, linkId),
    templates: templateActions(api),
    views: viewActions(api),
    explain: (id) => loadExplain(api, id),
    prefill: (id) => prefillRule(api, id),
  };
}

const ALL = { params: { query: { limit: 200 } } } as const;

/** Read the names of accounts, scopes, categories, tags, members, and of the people who sign in. */
export async function loadCatalog(api: Client<paths>): Promise<TxnCatalog | Failure> {
  const [accounts, scopes, categories, tags, members, users] = await Promise.all([
    outcome(api.GET("/api/v1/accounts", ALL)),
    outcome(api.GET("/api/v1/scopes", ALL)),
    outcome(api.GET("/api/v1/categories", ALL)),
    everyPage((query) => outcome(api.GET("/api/v1/tags", { params: { query } }))),
    outcome(api.GET("/api/v1/members", ALL)),
    outcome(api.GET("/api/v1/users", ALL)),
  ]);
  return firstFailure(accounts, scopes, categories, tags, members, users)
    ?? readCatalog(dataOf(accounts), dataOf(scopes), dataOf(categories), dataOf(tags), dataOf(members), dataOf(users));
}

/** Read one page of registered lines, the newest first. */
export async function loadLines(api: Client<paths>, query: LineQuery): Promise<Page<TxnRow> | Failure> {
  const sent = await outcome(api.GET("/api/v1/transactions", { params: { query } }));
  if (sent.kind !== "ok") {
    return sent;
  }
  const page = readTxnPage(sent.data);
  return { rows: page.items, next: page.nextCursor, totals: readTotals(sent.data) };
}

/** Read the subcategories of a category, page after page. */
export async function loadSubcategories(
  api: Client<paths>,
  categoryId: string,
  cursor: string | null = null,
  before: readonly Subcategory[] = [],
): Promise<{ readonly rows: readonly Subcategory[] } | Failure> {
  const query = { limit: 200, ...(cursor === null ? {} : { cursor }) };
  const sent = await outcome(api.GET("/api/v1/categories/{category_id}/subcategories", {
    params: { path: { category_id: categoryId }, query },
  }));
  const page = parsed(sent, readSubcategories);
  if (isFailure(page)) {
    return page;
  }
  const rows = [...before, ...page.rows];
  return page.next === null || page.next === cursor ? { rows } : loadSubcategories(api, categoryId, page.next, rows);
}

/** Read one registered line. */
export async function loadDetail(api: Client<paths>, id: string): Promise<TxnDetail | Failure> {
  const sent = await outcome(api.GET("/api/v1/transactions/{txn_id}", { params: { path: { txn_id: id } } }));
  return parsed(sent, readTxnDetail);
}

/** Replace the parts of one registered line. */
export async function saveAllocations(
  api: Client<paths>,
  id: string,
  body: AllocationSave & { readonly ok: true },
): Promise<TxnDetail | Failure> {
  const sent = await outcome(api.PUT("/api/v1/transactions/{txn_id}/allocations", {
    params: { path: { txn_id: id } },
    body: {
      allocations: body.allocations.map((row) => ({ ...row, tags: [...row.tags] })),
      attestation: body.attestation === null ? null : {
        total_count: body.attestation.total_count,
        total_minor: body.attestation.total_minor,
        by_scope: body.attestation.by_scope.map((row) => ({
          scope_id: row.scope_id,
          count: row.count,
          total_minor: row.total_minor,
        })),
      },
    },
  }));
  return parsed(sent, readTxnDetail);
}

/** Put labels on every part of many lines. All of them change, or none. */
async function bulkUpdate(api: Client<paths>, body: BulkBody): Promise<{ readonly updated: true } | Failure> {
  const sent = await outcome(api.POST("/api/v1/transactions:bulk-update", { body }));
  return sent.kind === "ok" ? { updated: true } : sent;
}

/** Replace the note of one line. */
export async function saveNote(api: Client<paths>, id: string, notes: string | null): Promise<TxnDetail | Failure> {
  const sent = await outcome(api.PATCH("/api/v1/transactions/{txn_id}", { params: { path: { txn_id: id } }, body: { notes } }));
  return parsed(sent, readTxnDetail);
}

/** Link two lines. */
export async function addLink(api: Client<paths>, { fromId, toId, linkType }: NewLink): Promise<{ readonly linked: true } | Failure> {
  const sent = await outcome(api.POST("/api/v1/transactions/{txn_id}/links", {
    params: { path: { txn_id: fromId } },
    body: { to_txn_id: toId, link_type: linkType },
  }));
  return sent.kind === "ok" ? { linked: true } : sent;
}

/** Take a link of one line away. Both lines stay. */
export async function removeLink(api: Client<paths>, id: string, linkId: string): Promise<{ readonly linked: false } | Failure> {
  const sent = await outcome(api.DELETE("/api/v1/transactions/{txn_id}/links/{link_id}", { params: { path: { txn_id: id, link_id: linkId } } }));
  return sent.kind === "ok" ? { linked: false } : sent;
}

/** The trace, plus whether the deciding rule is already past the override threshold. */
export async function loadExplain(api: Client<paths>, id: string): Promise<ExplainView | Failure> {
  const sent = await outcome(api.GET("/api/v1/transactions/{txn_id}/explain", { params: { path: { txn_id: id } } }));
  const trace = parsed(sent, readExplain);
  if ("kind" in trace) {
    return trace;
  }
  const lint = await outcome(api.GET("/api/v1/rules:lint", { params: { query: { limit: 200 } } }));
  const findings = lint.kind === "ok" ? readFindings(lint.data) : [];
  return { trace, override: ruleWasOverridden(trace.ruleId, findings) };
}

/** Prefill a rule from this line. The rule is not saved. */
export async function prefillRule(api: Client<paths>, id: string): Promise<{ readonly draft: unknown } | Failure> {
  const sent = await outcome(api.POST("/api/v1/rules/from-transaction/{item_id}", { params: { path: { item_id: id } } }));
  return sent.kind === "ok" ? { draft: sent.data } : sent;
}
