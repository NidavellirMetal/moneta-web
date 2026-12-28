import assert from "node:assert/strict";
import { test } from "node:test";

import {
  byPriority,
  canReorder,
  ruleEditorId,
  listQuery,
  mergeOrder,
  moveId,
  moveKey,
  ordered,
  overridePercent,
  readGroups,
  readRules,
  readUpdated,
  ruleHref,
  ruleQuery,
  sameOrder,
  type RuleRow,
} from "./rules.ts";

function row(patch: Partial<RuleRow> & Pick<RuleRow, "id" | "name">): RuleRow {
  return {
    priority: 10,
    enabled: true,
    groupId: "",
    origin: "manual",
    archived: false,
    hits30: 0,
    hitsTotal: 0,
    overridden: 0,
    lint: [],
    rulesetVersion: 1,
    match: null,
    action: null,
    ...patch,
  };
}

void test("the editor path is the rule id", () => {
  assert.equal(ruleEditorId("/rules/new"), "new");
  assert.equal(ruleEditorId("/rules/r1"), "r1");
  assert.equal(ruleEditorId("/rules"), null);
  assert.equal(ruleEditorId("/rules/r1/extra"), null);
});

void test("the list path and its filters round-trip", () => {
  const query = ruleQuery("/rules?q=Regra&group=g1&state=archived&origin=manual&lint=conflict");
  assert.deepEqual(query, { q: "Regra", groupId: "g1", state: "archived", origin: "manual", lint: "conflict" });
  assert.deepEqual(ruleQuery(ruleHref(query)), query);
  assert.equal(ruleHref(ruleQuery("/rules")), "/rules");
  assert.deepEqual(ruleQuery("/rules?state=maybe&origin=nope&lint=shadow"), ruleQuery("/rules"));
  assert.equal(canReorder(ruleQuery("/rules")), true);
  assert.equal(canReorder(query), false);
});

void test("the engine query has only what the filters ask for", () => {
  assert.deepEqual(listQuery(ruleQuery("/rules"), ""), { limit: 200 });
  assert.deepEqual(listQuery(ruleQuery("/rules?q= Regra &state=off"), ""), { limit: 200, q: "Regra", enabled: false });
  assert.deepEqual(listQuery(ruleQuery("/rules?state=on"), ""), { limit: 200, enabled: true });
  assert.deepEqual(
    listQuery(ruleQuery("/rules?state=archived&origin=imported&lint=conflict&group=g1"), "c1"),
    { limit: 200, group_id: "g1", archived: true, origin: "imported", lint_code: "conflict", cursor: "c1" },
  );
});

void test("priority order puts a missing priority last", () => {
  const sorted = byPriority([
    row({ id: "b", name: "Beta", priority: null }),
    row({ id: "a", name: "Alfa", priority: null }),
    row({ id: "c", name: "Casa", priority: 20 }),
    row({ id: "d", name: "Detalhe", priority: 10 }),
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ["d", "c", "a", "b"]);
  const same = byPriority([row({ id: "b", name: "Beta", priority: 10 }), row({ id: "a", name: "Alfa", priority: 10 })]);
  assert.deepEqual(same.map((item) => item.id), ["a", "b"]);
});

void test("reorder swaps neighbours and stops at the ends", () => {
  assert.deepEqual(moveId(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveId(["a", "b"], "b", 1), null);
  assert.equal(moveId(["a"], "missing", 1), null);
  assert.equal(moveKey("ArrowUp", true), -1);
  assert.equal(moveKey("ArrowDown", true), 1);
  assert.equal(moveKey("ArrowUp", false), null);
  assert.equal(moveKey("Enter", true), null);
  assert.equal(sameOrder(["a"], ["a"]), true);
  assert.equal(sameOrder(["a"], ["b"]), false);
  assert.equal(sameOrder(["a"], ["a", "b"]), false);
  const rules = [row({ id: "a", name: "A" }), row({ id: "b", name: "B" })];
  assert.deepEqual(ordered(rules, ["b", "missing"]).map((item) => item.id), ["b"]);
});

void test("the override rate counts the proposals that were kept and the changed ones", () => {
  assert.equal(overridePercent(1, 3), 25);
  assert.equal(overridePercent(1, 0), 100);
  assert.equal(overridePercent(0, 0), null);
});

void test("an order that is not saved yet stays when the rules are read again", () => {
  const rules = ["a", "b", "d"].map((id) => row({ id, name: id }));
  assert.deepEqual(mergeOrder(["c", "b", "a"], rules), ["b", "a", "d"]);
});

void test("a rule page skips a row that is not a rule", () => {
  const page = readRules({
    items: [
      "no",
      { id: "r1", name: "Regra teste", ruleset_version: 3, priority: 10, enabled: true, group_id: "g1", origin: "manual", archived_at: null, stats: { hits_30d: 2, hits_total: 4, overridden_total: 1 }, lint_codes: ["shadow", 2], action: { type: "classify", category_code: "varias" } },
      { id: "r2", name: "" },
      { name: "Sem id", ruleset_version: 1 },
      { id: "r3", name: "Casa", ruleset_version: 1, priority: 1.5, archived_at: "", stats: null, lint_codes: "no" },
      { id: "r4", name: "Arquivo", ruleset_version: 1, archived_at: "2099-01-01T00:00:00", stats: { hits_30d: 1.5, hits_total: "no", overridden_total: null } },
    ],
    next_cursor: "c1",
  });
  assert.ok(page !== null);
  assert.equal(page.items.length, 3);
  const first = page.items[0];
  assert.ok(first !== undefined);
  assert.deepEqual(first.action, { type: "classify", category_code: "varias" });
  assert.equal(first.hits30, 2);
  assert.equal(first.lint.length, 1);
  assert.equal(page.next, "c1");
  const third = page.items[1];
  assert.ok(third !== undefined);
  assert.equal(third.priority, null);
  assert.equal(third.archived, false);
  assert.equal(third.hitsTotal, 0);
  const archived = page.items[2];
  assert.ok(archived !== undefined);
  assert.equal(archived.archived, true);
  assert.equal(archived.hits30, 0);
  assert.equal(readRules({}), null);
  assert.equal(readRules(null), null);
  assert.equal(readRules([]), null);
  const blank = readRules({ items: [], next_cursor: "" });
  assert.equal(blank?.next, null);
});

void test("groups and an update count refuse a body that is not a page", () => {
  const groups = readGroups({ items: [{ id: "g1", name: "Grupo teste", enabled: true, sort: 0 }, { id: "g2", name: "" }, "no"] });
  assert.ok(groups !== null);
  assert.equal(groups.length, 1);
  assert.equal(readGroups({}), null);
  assert.equal(readGroups(null), null);
  assert.equal(readUpdated({ updated: 2 }), 2);
  assert.equal(readUpdated({ updated: 1.5 }), null);
  assert.equal(readUpdated(null), null);
  assert.equal(readUpdated([]), null);
});
