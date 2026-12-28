import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import {
  attestChosen,
  byRuleset,
  hasManual,
  labelRows,
  readCursor,
  readRows,
  readRun,
  readRuns,
  runHref,
  runId,
  scopeRows,
  windowOf,
  windowReady,
  type DiffRow,
  type Part,
} from "./reclassify.ts";

function part(scope: string, category: string, amount: number, more: Partial<Part> = {}): Part {
  return { scope, category, subcategory: "", beneficiaryId: null, tags: [], amount, source: "rule", ...more };
}

const scope: DiffRow = {
  txnId: "11111111-1111-1111-1111-111111111111",
  before: [part("conjunta", "varias", -100)],
  after: [part("isolada", "varias", -100)],
  scopeChange: true,
  applied: false,
};

const label: DiffRow = {
  txnId: "22222222-2222-2222-2222-222222222222",
  before: [part("conjunta", "casa", -50)],
  after: [part("conjunta", "varias", -50)],
  scopeChange: false,
  applied: false,
};

void test("a preview address keeps the window", () => {
  assert.equal(runId("/rules/runs/r1"), "r1");
  assert.equal(runId("/rules"), null);
  assert.equal(runId("/rules/runs/r1/items"), null);
  const href = runHref("r1", { from: "2099-01-01", to: "2099-03-31", accountId: "a1", includeManual: true });
  assert.equal(windowOf(href).includeManual, true);
  assert.equal(windowOf(href).accountId, "a1");
  assert.equal(windowReady({ from: "2099-04-01", to: "2099-01-01", accountId: "", includeManual: false }), false);
  assert.equal(windowReady({ from: "", to: "2099-01-01", accountId: "", includeManual: false }), false);
});

void test("rows split and the scope summary uses the after parts", () => {
  assert.deepEqual(scopeRows([scope, label]).map((row) => row.txnId), [scope.txnId]);
  assert.deepEqual(labelRows([scope, label]).map((row) => row.txnId), [label.txnId]);
  const ready = attestChosen([scope, label], [{ id: "s1", code: "conjunta" }, { id: "s2", code: "isolada" }], true, [scope.txnId]);
  assert.equal(ready.kind, "ready");
  assert.equal(ready.body.total_count, 2);
  assert.equal(ready.body.total_minor, -150);
  assert.equal(attestChosen([label], [], false, []).kind, "none");
  assert.equal(attestChosen([scope], [], false, [scope.txnId]).kind, "missing");
  const run = readRun({
    id: "r1",
    status: "previewed",
    result_hash: "abc",
    counts: { would_change: 2, scope_changes: 1, unchanged: 3, skipped_manual: 0, skipped_linked: 1 },
  });
  assert.equal(run?.wouldChange, 2);
  assert.equal(readRun({ id: "r1" }), null);
  assert.equal(readRows({ items: [{ txn_id: scope.txnId, before: { parts: scope.before.map(stored) }, after: { parts: [{ amount_minor: "x" }] }, scope_change: true }] })[0]?.after.length, 0);
  assert.equal(readCursor({ next_cursor: "c1" }), "c1");
  assert.equal(readCursor({}), null);
});

void test("a broken preview document is ignored", () => {
  const head = { id: "r1", status: "previewed", result_hash: "abc" };
  assert.equal(readRun(null), null);
  assert.equal(readRun(head), null);
  assert.equal(readRun({ ...head, counts: { would_change: 1, scope_changes: "x", unchanged: 0, skipped_manual: 0, skipped_linked: 0 } }), null);
  assert.equal(readRun({ ...head, counts: { would_change: 1, scope_changes: 0, unchanged: 1.5, skipped_manual: 0, skipped_linked: 0 } }), null);
  assert.equal(readRows(null).length, 0);
  assert.equal(readRows({}).length, 0);
  assert.equal(readRows({ items: [null, { txn_id: "t1" }] }).length, 1);
  assert.equal(readRuns(null).length, 0);
  assert.equal(readRuns({ items: [null, head] }).length, 0);
});

void test("every row is either a scope change or a category change", async () => {
  await fc.assert(fc.property(fc.array(fc.boolean(), { maxLength: 12 }), (flags) => {
    const rows = flags.map((moved, index) => ({ ...label, txnId: `t${String(index)}`, scopeChange: moved }));
    assert.equal(scopeRows(rows).length + labelRows(rows).length, rows.length);
    assert.ok(scopeRows(rows).every((row) => row.scopeChange));
    assert.ok(labelRows(rows).every((row) => !row.scopeChange));
  }));
});

void test("a line keeps every label, and where the labels come from", () => {
  const stored = { scope_code: "conjunta", category_code: "casa", subcategory_code: "renda", beneficiary_id: "m1", tags: ["Férias 2025"], amount_minor: -50, source: "manual" };
  const [row] = readRows({ items: [{ txn_id: "t1", before: { parts: [stored] }, after: { parts: [{ ...stored, subcategory_code: null, beneficiary_id: null, tags: [], source: "rule" }] } }] });
  assert.ok(row !== undefined);
  assert.deepEqual(row.before, [part("conjunta", "casa", -50, { subcategory: "renda", beneficiaryId: "m1", tags: ["Férias 2025"], source: "manual" })]);
  assert.deepEqual(row.after, [part("conjunta", "casa", -50)]);
  assert.equal(hasManual([row]), true);
  assert.equal(hasManual([label]), false);
});

void test("the runs of the newest rules come first", () => {
  const counts = { would_change: 1, scope_changes: 0, unchanged: 0, skipped_manual: 0, skipped_linked: 0, skipped_modified: 2 };
  const run = (id: string, version: number, rule: string | null) => ({ id, status: "applied", result_hash: "abc", ruleset_version: version, rule_id: rule, counts });
  const runs = byRuleset(readRuns({ items: [run("r1", 1, null), run("r2", 3, "x"), run("r3", 3, null)] }));
  assert.deepEqual(runs.map((item) => [item.id, item.ruleId, item.skippedModified]), [["r2", "x", 2], ["r3", null, 2], ["r1", null, 2]]);
});

function stored(part: { readonly scope: string; readonly category: string; readonly amount: number }) {
  return { scope_code: part.scope, category_code: part.category, amount_minor: part.amount };
}
