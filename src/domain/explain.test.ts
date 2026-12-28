import assert from "node:assert/strict";
import { test } from "node:test";

import { percentOf, readExplain, ruleWasOverridden } from "./explain.ts";

const trace = {
  step: "rule",
  linker: null,
  rule: {
    id: "r1",
    version: 2,
    tag_rules: ["r2", 1],
    tags: ["viagemteste"],
    trace: [{ rule_id: "r1", matched: true, failed: ["/match", ""] }, { matched: false }],
  },
  inactive_higher: [{ id: "r3", name: "Regra teste", archived: true }, { id: "" }],
  history: { count: 4, share: "0.950" },
  model: { scopes: [["conjunta", "0.800"], ["nope"]], labels: [["varias|cinema", "0.200"], ["casa", "0.100"]] },
  stale_rule_version: true,
  current: { type: "classify", scope_code: "conjunta", category_code: "varias" },
};

void test("a trace keeps the deciding rule and drops a broken row", () => {
  const read = readExplain(trace);
  assert.ok(read !== null);
  assert.equal(read.ruleId, "r1");
  assert.equal(read.matched, 1);
  assert.equal(read.historyShare, 95);
  assert.equal(read.scopes[0]?.percent, 80);
  assert.deepEqual(read.labels, [
    { categoryCode: "varias", subcategoryCode: "cinema", percent: 20 },
    { categoryCode: "casa", subcategoryCode: null, percent: 10 },
  ]);
  assert.equal(read.inactive[0]?.archived, true);
  assert.equal(read.stale, true);
  assert.deepEqual(read.today, { scopeCode: "conjunta", categoryCode: "varias" });
});

void test("a missing trace and a quiet rule stay empty", () => {
  assert.equal(readExplain(null), null);
  const quiet = readExplain({ step: "none" });
  assert.ok(quiet !== null);
  assert.equal(quiet.ruleId, null);
  assert.equal(quiet.today, null);
  const open = readExplain({ step: null, current: { type: "classify", scope_code: null, category_code: "varias" } });
  assert.deepEqual([open?.step, open?.today], ["none", { scopeCode: null, categoryCode: "varias" }]);
  assert.equal(percentOf("1"), 100);
  assert.equal(percentOf("nope"), null);
  assert.equal(ruleWasOverridden("r1", [{ id: "f1", ruleId: "r1", code: "high_override", refs: [], rulesetVersion: 1 }]), true);
  assert.equal(ruleWasOverridden(null, []), false);
  assert.equal(ruleWasOverridden("r1", [{ id: "f1", ruleId: "r9", code: "broad_match", refs: [], rulesetVersion: 1 }]), false);
});

void test("a share that is not a decimal has no percent", () => {
  for (const share of [null, 0.5, "", "half", "-1", "1.", ".5"]) {
    assert.equal(percentOf(share), null);
  }
  assert.equal(percentOf("1"), 100);
});
