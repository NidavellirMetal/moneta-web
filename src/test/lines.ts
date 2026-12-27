import type { LedgerActions } from "../api/ledger.ts";
import { refused } from "../api/outcome.ts";
import type { TemplateActions } from "../api/templates.ts";
import type { ViewActions } from "../api/views.ts";
import type { ExplainTrace } from "../domain/explain.ts";
import type { TxnCatalog, TxnDetail, TxnPart, TxnRow } from "../domain/txnRead.ts";

/** Invented names for the tests of the transactions pages. */
export const CATALOG: TxnCatalog = {
  accounts: [{ id: "acc", name: "Conta Teste" }],
  scopes: [
    { id: "s1", code: "conjunta", label: { pt: "Conjunta", en: "Joint" } },
    { id: "s2", code: "ana", label: { pt: "Ana", en: "Ana" } },
  ],
  categories: [
    { id: "c1", code: "varias", label: { pt: "Várias", en: "Other" } },
    { id: "c2", code: "saude", label: { pt: "Saúde", en: "Health" } },
  ],
  tags: [{ id: "g1", name: "viagemteste" }, { id: "g2", name: "Férias & Sol" }],
  members: [{ id: "m1", name: "Ana Modelo" }],
  users: [{ id: "user-1", name: "Ana Modelo" }, { id: "user-2", name: "Rui Exemplo" }],
};

/** The signed-in person of the tests. */
export const ME = "user-1";

/** One part with the first labels. */
export function part(over: Partial<TxnPart> = {}): TxnPart {
  return {
    id: "part-1",
    amountMinor: -1000,
    scopeId: "s1",
    categoryId: "c1",
    subcategoryId: null,
    beneficiaryId: null,
    note: "",
    source: "rule",
    tagIds: [],
    ...over,
  };
}

/** One registered line with one part. */
export function row(over: Partial<TxnRow> = {}): TxnRow {
  return {
    id: "line-1",
    accountId: "acc",
    valueDate: "2099-04-02",
    description: "LOJA TESTE",
    merchantKey: "LOJA TESTE",
    txnType: "purchase",
    amountMinor: -1000,
    currency: "EUR",
    confirmedAt: "2099-04-03T00:00:00Z",
    confirmedBy: ME,
    notes: "",
    linked: false,
    allocations: [part()],
    ...over,
  };
}

/** The same line as the page of the line reads it. */
export function detail(over: Partial<TxnDetail> = {}): TxnDetail {
  return { ...row(), bookingDate: "2099-04-01", links: [], audit: [], ...over };
}

/** Why the line has its labels. Nothing decided unless a test says so. */
export function trace(over: Partial<ExplainTrace> = {}): ExplainTrace {
  return {
    step: "none",
    linker: "",
    ruleId: null,
    version: null,
    tagRuleIds: [],
    tags: [],
    matched: 0,
    inactive: [],
    historyCount: null,
    historyShare: null,
    scopes: [],
    labels: [],
    stale: false,
    today: null,
    ...over,
  };
}

/** Engine calls for the split templates. There is none unless a test says so. */
export function templates(over: Partial<TemplateActions> = {}): TemplateActions {
  return {
    list: () => Promise.resolve({ rows: [] }),
    save: (id, name, parts) => Promise.resolve({ id: id ?? "new", name, parts }),
    remove: () => Promise.resolve({ removed: true }),
    preview: () => Promise.resolve({ shares: [] }),
    ...over,
  };
}

/** Engine calls for the saved views. There is none unless a test says so. */
export function views(over: Partial<ViewActions> = {}): ViewActions {
  return {
    list: () => Promise.resolve({ rows: [] }),
    save: (name, query) => Promise.resolve({ rows: [{ name, page: "transactions", query }] }),
    remove: () => Promise.resolve({ rows: [] }),
    ...over,
  };
}

/** Engine calls that answer with the invented line. */
export function ledger(over: Partial<LedgerActions> = {}): LedgerActions {
  return {
    catalog: () => Promise.resolve(CATALOG),
    lines: () => Promise.resolve({ rows: [row()], next: null, totals: { count: 1, totalMinor: -1000 } }),
    subcategories: () => Promise.resolve({ rows: [] }),
    detail: () => Promise.resolve(detail()),
    save: () => Promise.resolve(detail()),
    bulk: () => Promise.resolve({ updated: true }),
    note: () => Promise.resolve(detail()),
    link: () => Promise.resolve({ linked: true }),
    unlink: () => Promise.resolve({ linked: false }),
    templates: templates(),
    views: views(),
    explain: () => Promise.resolve({ trace: trace(), override: false }),
    prefill: () => Promise.resolve(refused(404, "not_found")),
    ...over,
  };
}
