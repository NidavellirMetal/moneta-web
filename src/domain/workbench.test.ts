import assert from "node:assert/strict";
import { test } from "node:test";

import {
  bySnooze,
  exportName,
  grouped,
  historyId,
  holdProposal,
  pointed,
  readAlias,
  readAliases,
  readCursor,
  readDocument,
  readFindings,
  readPlan,
  readRevisions,
  readSuggestions,
  ruleTab,
  sharePercent,
  takeProposal,
} from "./workbench.ts";

void test("workbench addresses and a held draft", () => {
  assert.equal(ruleTab("/rules/suggestions?x=1"), "suggestions");
  assert.equal(ruleTab("/rules/runs"), "runs");
  assert.equal(ruleTab("/rules?q=x"), "list");
  assert.equal(historyId("/rules/r1/history"), "r1");
  assert.equal(historyId("/rules/runs/history"), null);
  assert.equal(historyId("/rules//history"), null);
  assert.equal(readPlan(null), null);
  assert.equal(readDocument(null), null);
  assert.equal(sharePercent(9500), 95);
  assert.equal(exportName("2099-01-01"), "moneta-rules-2099-01-01.moneta-rules.json");
  holdProposal({ match: {} });
  assert.deepEqual(takeProposal(), { match: {} });
  assert.equal(takeProposal(), null);
});

void test("pages drop a broken row and keep a plan", () => {
  const suggestion = { id: "s1", merchant_key: "LOJA CASA", sign: "debit", support: 12, share_bp: 9500 };
  assert.equal(readSuggestions({ items: [suggestion, { id: "s2" }] })[0]?.merchant, "LOJA CASA");
  assert.equal(readSuggestions(null).length, 0);
  assert.equal(readFindings({ items: [{ id: "f1", rule_id: "r1", code: "conflict" }, null] }).length, 1);
  const groups = grouped(readFindings({ items: [{ id: "f1", rule_id: "r1", code: "conflict" }, { id: "f2", rule_id: "r2", code: "conflict" }] }));
  assert.equal(groups.length, 1);
  const alias = { id: "a1", pattern: "LOJA CASA*", is_regex: false, canonical: "LOJA CASA", priority: 1 };
  assert.equal(readAliases({ items: [alias, { id: "" }] }).length, 1);
  assert.equal(readAlias(alias)?.canonical, "LOJA CASA");
  assert.equal(readAlias(null), null);
  assert.equal(readCursor({ next_cursor: "c1" }), "c1");
  assert.equal(readCursor({}), null);
  const revision = { version: 2, change_note: "Nota teste", changed_at: "2099-01-01", changed_fields: ["name", 1] };
  assert.equal(readRevisions({ items: [revision, {}] })[0]?.fields.join(" "), "name");
  const plan = readPlan({
    summary: { groups: [{ op: "create", name: "Grupo teste" }], rules: [], templates: null, aliases: [{ op: "skip" }] },
    errors: [{ pointer: "/rules/0", code: "rule_invalid" }, {}],
  });
  assert.ok(plan !== null);
  assert.equal(plan.groups[0]?.op, "create");
  assert.equal(plan.errors.length, 1);
  assert.equal(readPlan({}), null);
  const file = readDocument({
    format: "moneta-rules",
    schema_version: 1,
    exported_at: "2099-01-01",
    groups: [{}],
    rules: [null],
    split_templates: [],
    merchant_aliases: [],
  });
  assert.equal(file?.groups.length, 1);
  assert.equal(readDocument({ format: "other" }), null);
});

void test("a missing list is an empty page", () => {
  const bare = readPlan({ summary: { groups: "no" }, errors: "no" });
  assert.equal(bare?.groups.length, 0);
  const file = readDocument({ format: "moneta-rules", schema_version: 1, exported_at: "2099-01-01", groups: "no", rules: [], split_templates: [], merchant_aliases: [] });
  assert.equal(file?.groups.length, 0);
  const revision = readRevisions({ items: [{ version: 1, changed_fields: "name" }] });
  assert.equal(revision[0]?.fields.length, 0);
});

void test("a suggestion that was put off waits until its day", () => {
  const items = readSuggestions({
    items: [
      { id: "s1", merchant_key: "LOJA", sign: "debit", support: 5, share_bp: 10000, snooze_until: null },
      { id: "s2", merchant_key: "CAFE", sign: "debit", support: 5, share_bp: 10000, snooze_until: "2099-01-02" },
    ],
  });
  const ids = (day: string) => Object.values(bySnooze(items, day)).map((list) => list.map((item) => item.id));
  assert.deepEqual(ids("2099-01-01"), [["s1"], ["s2"]]);
  assert.deepEqual(ids("2099-01-02"), [["s1", "s2"], []]);
});

void test("a finding and a version keep what they point at", () => {
  const [finding] = readFindings({ items: [{ id: "f1", rule_id: "r1", code: "conflict", ruleset_version: 7, detail: { refs: ["r2", 1] } }] });
  assert.deepEqual(finding, { id: "f1", ruleId: "r1", code: "conflict", refs: ["r2"], rulesetVersion: 7 });
  const [revision] = readRevisions({ items: [{ version: 2, changed_by: "u1", changed_at: "2099-01-01T00:00:00Z", snapshot: { match: { all: [] }, action: { type: "tag" } } }] });
  assert.deepEqual([revision?.by, revision?.match, revision?.action], ["u1", { all: [] }, { type: "tag" }]);
});

void test("a problem of an import names the entry of the file", () => {
  const file = readDocument({
    format: "moneta-rules", schema_version: 1, exported_at: "2099-01-01",
    groups: [], rules: [{ name: "Renda" }], split_templates: [], merchant_aliases: [{ pattern: "LOJA*" }],
  });
  assert.ok(file !== null);
  assert.deepEqual(pointed(file, "/rules/0/match"), { part: "rules", name: "Renda" });
  assert.deepEqual(pointed(file, "/merchant_aliases/0"), { part: "merchant_aliases", name: "LOJA*" });
  for (const pointer of ["", "/rules", "/rules/4/match", "/other/0"]) {
    assert.equal(pointed(file, pointer), null, pointer);
  }
});
