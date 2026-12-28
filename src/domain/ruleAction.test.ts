import assert from "node:assert/strict";
import { test } from "node:test";

import { actionOf, nextAction, NO_LABELS, parseAction, type Action, type ActionEvent } from "./ruleAction.ts";

function after(action: Action, ...events: readonly ActionEvent[]): Action {
  return events.reduce(nextAction, action);
}

void test("every label of a stored action comes back when the rule is saved", () => {
  const stored = {
    type: "classify",
    category_code: "casa",
    scope_code: "conjunta",
    subcategory_code: "renda",
    beneficiary_id: "m1",
    tags: ["Férias 2025", "casa"],
  };
  const action = parseAction(stored);
  assert.ok(action !== null);
  assert.deepEqual(actionOf(action), stored);
});

void test("a label that was left open is not in the document", () => {
  assert.equal(actionOf(NO_LABELS), null);
  const casa = after(NO_LABELS, { type: "labels", labels: { category: "casa" } });
  assert.deepEqual(actionOf(casa), { type: "classify", category_code: "casa", tags: [] });
  assert.equal(actionOf(after(casa, { type: "labels", labels: { category: "Casa" } })), null);
});

void test("another category drops the subcategory of the first one", () => {
  const renda = after(NO_LABELS, { type: "labels", labels: { category: "casa" } }, { type: "labels", labels: { subcategory: "renda" } });
  assert.equal(renda.type === "classify" ? renda.subcategory : null, "renda");
  const moved = after(renda, { type: "labels", labels: { category: "varias" } });
  assert.equal(moved.type === "classify" ? moved.subcategory : "", null);
});

void test("the tags stay between the two kinds that have them", () => {
  const tagged = after(NO_LABELS, { type: "labels", labels: { tags: ["Férias 2025"] } }, { type: "action", action: "tag" });
  assert.deepEqual(actionOf(tagged), { type: "tag", tags: ["Férias 2025"] });
  assert.deepEqual(after(tagged, { type: "action", action: "tag" }), tagged);
  assert.deepEqual(after(tagged, { type: "action", action: "classify" }), { ...NO_LABELS, tags: ["Férias 2025"] });
  assert.equal(actionOf(after(tagged, { type: "labels", labels: { tags: [] } })), null);
  const split = after(tagged, { type: "action", action: "split" });
  assert.equal(actionOf(split), null);
  assert.deepEqual(after(split, { type: "labels", labels: { tags: ["x"] } }), split);
  assert.deepEqual(actionOf(after(split, { type: "template", value: "m1" })), { type: "split", template_id: "m1" });
  assert.deepEqual(after(tagged, { type: "template", value: "m1" }), tagged);
  assert.deepEqual(after(split, { type: "action", action: "tag" }), { type: "tag", tags: [] });
});

void test("an action that is not known here is not read", () => {
  assert.deepEqual(parseAction({ type: "tag", tags: ["a", 1] }), { type: "tag", tags: ["a"] });
  assert.deepEqual(parseAction({ type: "split", template_id: "m1" }), { type: "split", templateId: "m1" });
  for (const action of [null, "tag", { type: "split" }, { type: "classify" }, { type: "other" }]) {
    assert.equal(parseAction(action), null);
  }
});
