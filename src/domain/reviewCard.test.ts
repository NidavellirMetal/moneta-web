import assert from "node:assert/strict";
import { test } from "node:test";

import type { ReviewCard } from "./review.ts";
import { allowedKeys, cardKeys, labelsOf, partsOf, readScopeKinds, readTxnIds, splitOf } from "./reviewCard.ts";
import { commandFor, type KeyPress } from "./shortcuts.ts";
import { reduceSplit } from "./split.ts";

const part = {
  scopeCode: "conjunta",
  categoryCode: "varias",
  subcategoryCode: "sub",
  beneficiaryId: "b1",
  tags: ["viagemteste"],
  amountMinor: -1000,
  note: "nota",
  source: "rule",
} as const;

const line: ReviewCard = {
  id: "line",
  groupId: null,
  description: "COMPRA LOJA CASA",
  valueDate: "2024-01-02",
  amountMinor: -1000,
  currency: "EUR",
  hash: "a".repeat(64),
  band: "low",
  defaultScope: false,
  duplicateOf: null,
  parts: [part],
};

function press(key: string, code = "", shiftKey = false): KeyPress {
  return { key, code, shiftKey, altKey: false, ctrlKey: false, metaKey: false, repeat: false, target: null };
}

void test("the card keys pick a scope by its place, and only characters turn off", () => {
  const keys = cardKeys(2, 3);
  assert.equal(commandFor(keys, press("2", "Digit2")), "pick1");
  assert.equal(commandFor(cardKeys(2, 1), press("2", "Digit2")), null);
  assert.equal(commandFor(keys, press("!", "Digit1", true)), "scope0");
  assert.equal(commandFor(keys, press("#", "Digit3", true)), null);
  assert.equal(commandFor(keys, press("S")), "split");
  assert.equal(cardKeys(12, 0).filter((item) => item.command.startsWith("scope")).length, 9);
  assert.deepEqual(allowedKeys(keys, false).map((item) => item.command), ["confirm", "prev", "next"]);
  assert.equal(allowedKeys(keys, true), keys);
});

void test("a split keeps what its editor does not show, and a changed row is manual", () => {
  const state = splitOf(line);
  assert.deepEqual(partsOf(line, state.rows), [part]);
  const added = reduceSplit(reduceSplit(state, { type: "add" }), { type: "equal" });
  const parts = partsOf(line, added.rows);
  assert.deepEqual(parts.map((item) => [item.amountMinor, item.source, item.beneficiaryId, item.note]), [
    [-500, "manual", "b1", "nota"],
    [-500, "manual", null, null],
  ]);
  assert.equal(parts[0]?.subcategoryCode, "sub");
  const moved = reduceSplit(state, { type: "category", key: "p0", categoryId: "casa" });
  assert.equal(partsOf(line, moved.rows)[0]?.subcategoryCode, null);
  assert.equal(splitOf({ ...line, parts: [{ ...part, note: null }] }).rows[0]?.note, "");
});

void test("scope kinds, registered ids, and labels are read as words", () => {
  assert.deepEqual([...readScopeKinds({ items: [{ id: "s1", kind: "joint" }, { id: "s2", kind: "x" }, null] })], [["s1", "joint"]]);
  assert.equal(readScopeKinds(null).size, 0);
  assert.deepEqual(readTxnIds({ txn_ids: ["t1", 2] }), ["t1"]);
  assert.deepEqual(readTxnIds(undefined), []);
  const names = [{ code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }];
  assert.equal(labelsOf(line, names, [], "en"), "Joint · varias");
});
