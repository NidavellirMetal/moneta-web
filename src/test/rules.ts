import { act } from "react";

import { refused } from "../api/outcome.ts";
import type { RunActions } from "../api/reclassify.ts";
import type { NameActions, RuleCatalog } from "../api/ruleCatalog.ts";
import type { EditorActions, TestReport } from "../api/ruleEditor.ts";
import type { RulesActions } from "../api/rules.ts";
import type { BenchActions } from "../api/workbench.ts";
import type { RunView } from "../domain/reclassify.ts";
import type { RuleRow } from "../domain/rules.ts";
import { CATALOG } from "./lines.ts";

/** Invented names for the tests of the rules pages. */
export const RULE_CATALOG: RuleCatalog = {
  ...CATALOG,
  templates: [{ id: "m1", name: "Metade" }],
  groups: [{ id: "g1", name: "Casa", enabled: true, sort: 0 }, { id: "g2", name: "Viagens", enabled: false, sort: 1 }],
};

/** One condition that every editor can show. */
export function says(value: string, op = "contains"): Record<string, unknown> {
  return { all: [{ field: "description", op, value }] };
}

export function ruleRow(over: Partial<RuleRow> = {}): RuleRow {
  return {
    id: "r1",
    name: "Renda",
    priority: 10,
    enabled: true,
    groupId: "",
    origin: "manual",
    archived: false,
    hits30: 2,
    hitsTotal: 9,
    overridden: 0,
    lint: [],
    rulesetVersion: 4,
    match: says("RENDA"),
    action: { type: "classify", scope_code: "conjunta", category_code: "varias" },
    ...over,
  };
}

/** Three rules in the order that they run. */
export const THREE: readonly RuleRow[] = [
  ruleRow(),
  ruleRow({ id: "r2", name: "Farmácia", priority: 20 }),
  ruleRow({ id: "r3", name: "Viagens", priority: 30 }),
];

/** Engine calls for the names. */
function names(): NameActions {
  return {
    catalog: () => Promise.resolve(RULE_CATALOG),
    subcategories: (categoryId) => Promise.resolve({
      rows: categoryId === "c2" ? [{ id: "x1", code: "farmacia", label: { pt: "Farmácia", en: "Pharmacy" }, categoryId }] : [],
    }),
  };
}

/** Engine calls for the list. Every write succeeds unless a test says otherwise. */
export function rulesOf(rows: readonly RuleRow[] = THREE, over: Partial<RulesActions & NameActions> = {}): RulesActions & NameActions {
  return {
    ...names(),
    list: () => Promise.resolve({ items: rows, version: 4, complete: true }),
    groups: () => Promise.resolve({ items: RULE_CATALOG.groups }),
    reorder: () => Promise.resolve(null),
    bulk: (_op, ids) => Promise.resolve({ updated: ids.length }),
    setGroupEnabled: () => Promise.resolve(null),
    createGroup: () => Promise.resolve(null),
    duplicate: () => Promise.resolve(null),
    restore: () => Promise.resolve(null),
    ...over,
  };
}

const NO = () => Promise.resolve(refused(404, "not_found"));

/** Engine calls for the other parts of the page. They have nothing to show unless a test says so. */
export function benchOf(over: Partial<BenchActions> = {}): BenchActions {
  const none = () => Promise.resolve({ items: [], complete: true });
  return {
    suggestions: none,
    accept: NO,
    dismiss: () => Promise.resolve({ status: "dismissed" }),
    findings: none,
    job: () => Promise.resolve({ state: "done" }),
    lint: () => Promise.resolve({ jobId: "j1" }),
    aliases: none,
    saveAlias: NO,
    deleteAlias: () => Promise.resolve({ ok: true }),
    exportRules: NO,
    importRules: NO,
    revisions: () => Promise.resolve({ items: [] }),
    restore: () => Promise.resolve({ ok: true }),
    ...over,
  };
}

export function runView(over: Partial<RunView> = {}): RunView {
  return {
    id: "p1",
    ruleId: null,
    rulesetVersion: 4,
    status: "previewed",
    hash: "abc",
    wouldChange: 2,
    scopeChanges: 1,
    unchanged: 5,
    skippedManual: 0,
    skippedLinked: 0,
    skippedModified: 0,
    ...over,
  };
}

/** Engine calls for the runs. */
export function runsOf(over: Partial<RunActions> = {}): RunActions {
  return {
    preview: () => Promise.resolve({ id: "p1" }),
    list: () => Promise.resolve({ items: [], complete: true }),
    state: () => Promise.resolve(runView()),
    load: NO,
    apply: NO,
    revert: NO,
    ...over,
  };
}

export const REPORT: TestReport = { matched: 3, changes: 2, pending: 1, truncated: false, sample: [], tried: null };

/** Engine calls for the editor. */
export function editorOf(over: Partial<EditorActions> = {}): EditorActions {
  return {
    ...names(),
    loadRule: NO,
    createRule: () => Promise.resolve({ id: "r9", version: 1 }),
    saveRule: () => Promise.resolve({ id: "r1", version: 4 }),
    validateRule: () => Promise.resolve(null),
    testRule: () => Promise.resolve(REPORT),
    ...over,
  };
}

/** Let the answers of the engine arrive. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 6; turn += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}
