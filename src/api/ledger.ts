import type { Client } from "openapi-fetch";

import { nextApi, readSubcategories, readTotals, type Subcategory } from "./nextContract.ts";
import { dataOf, firstFailure, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import { readExplain, ruleWasOverridden, type ExplainTrace } from "../domain/explain.ts";
import type { AllocationSave } from "../domain/txnDraft.ts";
import type { LineQuery } from "../domain/filters.ts";
import { readCatalog, readTxnDetail, readTxnPage, type TxnCatalog, type TxnDetail, type TxnRow } from "../domain/txnRead.ts";
import { readFindings } from "../domain/workbench.ts";
import type { paths } from "../generated/schema.ts";
import type { Page } from "../ui/usePages.ts";

export interface ExplainView {
  readonly trace: ExplainTrace;
  readonly override: boolean;
}

/** What the transactions page asks the engine to do. None of these register an import. */
export interface LedgerActions {
  readonly catalog: () => Promise<TxnCatalog | Failure>;
  readonly lines: (query: LineQuery) => Promise<Page<TxnRow> | Failure>;
  /** Every subcategory of a category, active or not. */
  readonly subcategories: (categoryId: string) => Promise<{ readonly rows: readonly Subcategory[] } | Failure>;
  readonly detail: (id: string) => Promise<TxnDetail | Failure>;
  readonly save: (id: string, body: AllocationSave & { readonly ok: true }) => Promise<TxnDetail | Failure>;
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
    explain: (id) => loadExplain(api, id),
    prefill: (id) => prefillRule(api, id),
  };
}

const ALL = { params: { query: { limit: 200 } } } as const;

/** Read the names of accounts, scopes, categories, tags, and members. */
export async function loadCatalog(api: Client<paths>): Promise<TxnCatalog | Failure> {
  const [accounts, scopes, categories, tags, members] = await Promise.all([
    outcome(api.GET("/api/v1/accounts", ALL)),
    outcome(api.GET("/api/v1/scopes", ALL)),
    outcome(api.GET("/api/v1/categories", ALL)),
    outcome(api.GET("/api/v1/tags", ALL)),
    outcome(api.GET("/api/v1/members", ALL)),
  ]);
  return firstFailure(accounts, scopes, categories, tags, members)
    ?? readCatalog(dataOf(accounts), dataOf(scopes), dataOf(categories), dataOf(tags), dataOf(members));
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
  const sent = await outcome(nextApi(api).GET("/api/v1/categories/{category_id}/subcategories", {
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

/** The trace, plus whether the deciding rule is already past the override threshold. */
export async function loadExplain(api: Client<paths>, id: string): Promise<ExplainView | Failure> {
  const sent = await outcome(api.GET("/api/v1/transactions/{txn_id}/explain", { params: { path: { txn_id: id } } }));
  const trace = parsed(sent, readExplain);
  if ("kind" in trace) {
    return trace;
  }
  const lint = await outcome(api.GET("/api/v1/rules:lint", { params: { query: { limit: 200 } as never } }));
  const findings = lint.kind === "ok" ? readFindings(lint.data) : [];
  return { trace, override: ruleWasOverridden(trace.ruleId, findings) };
}

/** Prefill a rule from this line. The rule is not saved. */
export async function prefillRule(api: Client<paths>, id: string): Promise<{ readonly draft: unknown } | Failure> {
  const sent = await outcome(api.POST("/api/v1/rules/from-transaction/{item_id}", { params: { path: { item_id: id } } }));
  return sent.kind === "ok" ? { draft: sent.data } : sent;
}
