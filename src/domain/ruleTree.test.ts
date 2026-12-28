import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { matchOf, parseRoot, pointerOf } from "./ruleDoc.ts";
import { blankDraft } from "./ruleDraft.ts";
import { canAdd, canNegate, canWrap, group, leaf, MOST_DEPTH, nextRoot, opsFor, type Group, type Node, type TreeEvent } from "./ruleTree.ts";

const { root: BLANK } = blankDraft();

function after(root: Group, ...events: readonly TreeEvent[]): Group {
  return events.reduce(nextRoot, root);
}

function idsOf(node: Node): readonly string[] {
  return node.kind === "leaf" ? [node.id] : [node.id, ...node.children.flatMap(idsOf)];
}

void test("an amount and a sign keep the shape of the engine", () => {
  const amount = after(BLANK, { type: "leaf", id: "leaf", field: "amount" });
  const between = (value: string) => matchOf(after(amount, { type: "leaf", id: "leaf", op: "between", value }));
  assert.deepEqual(between("10,20"), { all: [{ field: "amount", op: "between", value: [10, 20] }] });
  assert.equal(between("20,10"), null);
  assert.equal(between("1,x"), null);
  assert.equal(matchOf(after(amount, { type: "leaf", id: "leaf", value: "nope" })), null);
  assert.deepEqual(matchOf(after(amount, { type: "leaf", id: "leaf", value: "10" })), { all: [{ field: "amount", op: "eq", value: 10 }] });
  const sign = after(BLANK, { type: "leaf", id: "leaf", field: "sign" });
  assert.equal(matchOf(sign), null);
  assert.deepEqual(matchOf(after(sign, { type: "leaf", id: "leaf", value: "credit" })), { all: [{ field: "sign", op: "is", value: "credit" }] });
  assert.equal(matchOf(after(BLANK, { type: "leaf", id: "leaf", value: "x".repeat(201) })), null);
  assert.deepEqual(opsFor("merchant"), ["contains", "equals", "starts_with", "ends_with", "regex"]);
});

void test("a change that does not fit leaves the tree as it is", () => {
  const refused: readonly TreeEvent[] = [
    { type: "add", parentId: "leaf", id: "extra" },
    { type: "add", parentId: "missing", id: "extra" },
    { type: "add", parentId: "root", id: "" },
    { type: "add", parentId: "root", id: "leaf" },
    { type: "negate", id: "missing" },
    { type: "remove", id: "root" },
    { type: "remove", id: "leaf" },
    { type: "wrap", id: "root", groupId: "w" },
    { type: "wrap", id: "leaf", groupId: "" },
    { type: "wrap", id: "leaf", groupId: "leaf" },
    { type: "leaf", id: "root", value: "x" },
    { type: "mode", id: "leaf", mode: "any" },
  ];
  for (const event of refused) {
    assert.deepEqual(after(BLANK, event), BLANK, event.type);
  }
});

void test("a group goes with its last condition", () => {
  const nested = after(BLANK, { type: "add", parentId: "root", id: "second" }, { type: "wrap", id: "leaf", groupId: "inner" });
  assert.deepEqual(idsOf(nested), ["root", "inner", "leaf", "second"]);
  assert.deepEqual(idsOf(after(nested, { type: "remove", id: "leaf" })), ["root", "second"]);
});

void test("a negated group takes a level, so less fits inside it", () => {
  const nested = after(BLANK, { type: "wrap", id: "leaf", groupId: "w1" }, { type: "wrap", id: "leaf", groupId: "w2" });
  assert.equal(canAdd(nested, "w2"), true);
  assert.equal(canWrap(nested, "leaf"), false);
  assert.equal(canNegate(nested, "leaf"), false);
  assert.equal(canNegate(nested, "w2"), false, "the condition inside is on the last level already");
  const negated = after(BLANK, { type: "wrap", id: "leaf", groupId: "w1" }, { type: "negate", id: "w1" });
  assert.equal(canWrap(negated, "leaf"), false);
  assert.equal(canAdd(negated, "w1"), true);
  assert.equal(matchOf(group("root", "all", [group("a", "all", [group("b", "all", [group("c", "all", [leaf("d", "description", "contains", "LOJA")])])])])), null);
});

void test("a rule takes 20 conditions", () => {
  const full = after(BLANK, ...Array.from({ length: 30 }, (_, index) => ({ type: "add", parentId: "root", id: `a${String(index)}` }) as const));
  assert.equal(full.children.length, 20);
  assert.equal(canAdd(full, "root"), false);
});

void test("a stored condition gets an id for each place, and an edit changes one node", () => {
  const text = (value: string) => ({ field: "description", op: "contains", value });
  const match = { all: [{ any: [text("LOJA"), text("CAFE")] }, { not: { all: [text("RENDA")] } }] };
  const root = parseRoot(match);
  assert.ok(root !== null);
  const ids = idsOf(root);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(matchOf(root), match);
  const changed = after(root, { type: "leaf", id: "root.0.0", value: "LOJA TESTE" });
  assert.deepEqual(matchOf(changed), { all: [{ any: [text("LOJA TESTE"), text("CAFE")] }, { not: { all: [text("RENDA")] } }] });
  assert.equal(pointerOf(root, "root.0.1"), "/match/all/0/any/1");
  assert.equal(pointerOf(root, "root.1.0"), "/match/all/1/not/all/0");
  assert.equal(pointerOf(root, "missing"), null);
});

void test("a condition that the editor cannot show has no tree", () => {
  const known = { field: "description", op: "contains", value: "LOJA" };
  for (const match of [
    null,
    { all: [] },
    { all: [null] },
    { all: [known, { field: "account", op: "in", value: ["a1"] }] },
    { all: [{ field: "description", op: "in", value: ["LOJA"] }] },
    { not: { not: { all: [known] } } },
    { not: null },
  ]) {
    assert.equal(parseRoot(match), null, JSON.stringify(match));
  }
  assert.deepEqual(matchOf(parseRoot(known) ?? BLANK), { all: [known] });
});

void test("random edits keep a condition and the depth that the engine takes", async () => {
  const kinds = ["add", "negate", "wrap", "remove", "mode"] as const;
  await fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom(...kinds), fc.nat()), { maxLength: 24 }), (steps) => {
    let root = after(BLANK, { type: "leaf", id: "leaf", value: "LOJA" });
    steps.forEach(([kind, pick], index) => {
      const ids = idsOf(root);
      const id = ids[pick % ids.length] ?? "root";
      root = after(root, eventOf(kind, id, `n${String(index)}`), { type: "leaf", id: `n${String(index)}`, value: "LOJA" });
    });
    const match = matchOf(root);
    assert.ok(match !== null, "the engine would refuse it");
    assert.ok(levels(match) <= MOST_DEPTH);
    assert.deepEqual(matchOf(parseRoot(match) ?? BLANK), match);
  }));
});

function eventOf(kind: "add" | "negate" | "wrap" | "remove" | "mode", id: string, fresh: string): TreeEvent {
  switch (kind) {
    case "add":
      return { type: "add", parentId: id, id: fresh };
    case "wrap":
      return { type: "wrap", id, groupId: fresh };
    case "mode":
      return { type: "mode", id, mode: "any" };
    default:
      return { type: kind, id };
  }
}

/** The depth as the engine counts it: a `not` is a level too. */
function levels(value: unknown): number {
  const body = Object.entries(value as Record<string, unknown>);
  const inside = body.flatMap(([key, item]) => key === "not" ? [item] : key === "all" || key === "any" ? item as unknown[] : []);
  return 1 + Math.max(0, ...inside.map(levels));
}
