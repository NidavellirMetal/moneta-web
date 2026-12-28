import assert from "node:assert/strict";
import { test } from "node:test";

import { actionOf } from "./ruleAction.ts";
import { blankDraft, draftFromProposal, draftFromRule, draftMatch, reduceDraft, type DraftEvent } from "./ruleDraft.ts";

const CONDITION = { field: "description", op: "contains", value: "LOJA TESTE" };
const CLASSIFY = { type: "classify", category_code: "varias" };
const STORED = { id: "r1", name: "Regra teste", version: 3, priority: 20, description: "Nota teste", group_id: "g1", enabled: false, match: { all: [CONDITION] }, action: CLASSIFY };

function after(...events: readonly DraftEvent[]) {
  return events.reduce(reduceDraft, blankDraft());
}

void test("a new rule becomes the document of the engine", () => {
  const draft = after(
    { type: "text", field: "name", value: "Regra teste" },
    { type: "text", field: "groupId", value: "g1" },
    { type: "text", field: "note", value: "Nota" },
    { type: "enabled", value: false },
    { type: "leaf", id: "leaf", value: "LOJA TESTE" },
    { type: "labels", labels: { category: "varias" } },
  );
  assert.deepEqual([draft.name, draft.groupId, draft.note, draft.enabled], ["Regra teste", "g1", "Nota", false]);
  assert.deepEqual(draftMatch(draft), { all: [CONDITION] });
  assert.deepEqual(actionOf(draft.action), { ...CLASSIFY, tags: [] });
  assert.equal(draftMatch(blankDraft()), null);
});

void test("a stored rule keeps its fields and its place", () => {
  const draft = draftFromRule(STORED);
  assert.ok(draft !== null);
  assert.deepEqual(
    [draft.ruleId, draft.version, draft.priority, draft.description, draft.groupId, draft.enabled, draft.stored],
    ["r1", 3, 20, "Nota teste", "g1", false, null],
  );
  for (const broken of [null, { name: "Regra teste" }, { ...STORED, id: "" }, { ...STORED, version: "3" }, { ...STORED, match: null }, { ...STORED, action: { type: "other" } }]) {
    assert.equal(draftFromRule(broken), null);
  }
});

void test("a condition that the editor cannot show is saved as it came", () => {
  const match = { all: [CONDITION, { field: "account", op: "in", value: ["a1"] }] };
  const draft = draftFromRule({ ...STORED, match });
  assert.ok(draft !== null);
  const renamed = reduceDraft(reduceDraft(draft, { type: "text", field: "name", value: "Outro nome" }), { type: "add", parentId: "root", id: "extra" });
  assert.equal(renamed.name, "Outro nome");
  assert.equal(renamed.root, draft.root);
  assert.deepEqual(draftMatch(renamed), match);
});

void test("a suggestion draft needs a match and an action it can read", () => {
  const draft = draftFromProposal({ match: { all: [CONDITION] }, action: CLASSIFY, suggestion_id: "s1" });
  assert.ok(draft !== null);
  assert.deepEqual([draft.ruleId, draft.suggestionId], [null, "s1"]);
  assert.equal(draftFromProposal({ match: { all: [CONDITION] }, action: CLASSIFY })?.suggestionId, null);
  for (const proposal of [null, "text", { action: CLASSIFY }, { match: CONDITION }, { match: CONDITION, action: { type: "other" } }]) {
    assert.equal(draftFromProposal(proposal), null);
  }
});
