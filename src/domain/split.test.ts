import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import {
  equalShares,
  MOST_PARTS,
  openPercents,
  parsePercent,
  percentShares,
  ratioShares,
  reduceSplit,
  remainder,
  sameScopes,
  scopeSummary,
  signedLike,
  type SplitState,
} from "./split.ts";

const row = {
  key: "part-1",
  amountMinor: -1000,
  scopeId: "s1",
  categoryId: "c1",
  subcategoryId: null,
  beneficiaryId: null,
  tagNames: [],
  tagsKnown: true,
  note: "",
  source: "rule",
  percent: 0,
};

function state(): SplitState {
  return { total: -1000, rows: [row], nextKey: 1, mode: "amount" };
}

void test("equal shares sum to the total and keep its sign", async () => {
  assert.deepEqual(equalShares(-1000, 0), []);
  assert.deepEqual(equalShares(-1003, 3), [-335, -334, -334]);
  assert.deepEqual(equalShares(1003, 3), [335, 334, 334]);
  assert.deepEqual(percentShares(100, [50, 50]), [50, 50]);
  assert.deepEqual(percentShares(-101, [50, 50]), [-51, -50]);
  assert.equal(percentShares(100, [40]), null);
  assert.equal(percentShares(100, []), null);
  assert.equal(parsePercent("50"), 50);
  assert.equal(parsePercent("101"), null);
  assert.equal(parsePercent("no"), null);
  assert.equal(signedLike(-10, 0), true);
  assert.equal(signedLike(0, 1), false);
  assert.equal(signedLike(-10, -1), true);
  assert.equal(signedLike(-10, 1), false);
  await fc.assert(fc.property(
    fc.integer({ min: -20000, max: 20000 }),
    fc.integer({ min: 1, max: 8 }),
    (total, count) => {
      const shares = equalShares(total, count);
      return remainder(total, shares) === 0 && shares.every((part) => signedLike(total, part));
    },
  ));
});

void test("the reducer splits, edits, and refuses an empty percent", () => {
  const added = reduceSplit(state(), { type: "add" });
  assert.equal(added.rows.length, 2);
  assert.equal(added.rows[1]?.amountMinor, 0);
  const split = reduceSplit(added, { type: "equal" });
  assert.equal(remainder(split.total, split.rows.map((item) => item.amountMinor)), 0);
  const noted = reduceSplit(split, { type: "note", key: "part-1", note: "Nota teste" });
  assert.equal(noted.rows[0]?.note, "Nota teste");
  const kept = reduceSplit(state(), { type: "remove", key: "part-1" });
  assert.equal(kept.rows.length, 1);
  const removed = reduceSplit(added, { type: "remove", key: "p1" });
  assert.equal(removed.rows.length, 1);
  const moved = reduceSplit(state(), { type: "scope", key: "part-1", scopeId: "s2" });
  assert.equal(sameScopes(state().rows, moved.rows), false);
  assert.equal(sameScopes(state().rows, state().rows), true);
  const summary = scopeSummary(moved.rows, moved.total);
  assert.equal(summary.byScope[0]?.scopeId, "s2");
  assert.equal(summary.totalCount, 1);
  const edited = reduceSplit(moved, { type: "category", key: "part-1", categoryId: "c2" });
  assert.equal(edited.rows[0]?.categoryId, "c2");
  const amount = reduceSplit(state(), { type: "amount", key: "part-1", amountMinor: -500 });
  assert.equal(amount.rows[0]?.amountMinor, -500);
});

void test("percents start from the amounts, and give amounts once they add up", () => {
  const two = { ...state(), rows: [{ ...row, amountMinor: -667 }, { ...row, key: "part-2", amountMinor: -333 }] };
  const shown = reduceSplit(two, { type: "mode", mode: "percent" });
  assert.deepEqual(shown.rows.map((item) => [item.percent, item.amountMinor, item.source]), [[67, -667, "rule"], [33, -333, "rule"]]);
  assert.equal(openPercents(shown), false);
  const open = reduceSplit(shown, { type: "percent", key: "part-1", percent: 40 });
  assert.equal(openPercents(open), true);
  assert.equal(open.rows[0]?.amountMinor, -667);
  const closed = reduceSplit(open, { type: "percent", key: "part-2", percent: 60 });
  assert.deepEqual(closed.rows.map((item) => [item.amountMinor, item.source]), [[-400, "manual"], [-600, "manual"]]);
  assert.equal(openPercents(reduceSplit(open, { type: "mode", mode: "amount" })), false);
  assert.equal(openPercents(reduceSplit(closed, { type: "remove", key: "part-2" })), true);
  const nothing = reduceSplit({ ...two, total: 0, rows: two.rows.map((item) => ({ ...item, amountMinor: 0 })) }, { type: "mode", mode: "percent" });
  assert.deepEqual(nothing.rows.map((item) => item.percent), [50, 50]);
});

void test("the percents of any split add up to 100", async () => {
  await fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 90000 }), { minLength: 1, maxLength: MOST_PARTS }), (amounts) => {
    const rows = amounts.map((amount, index) => ({ ...row, key: String(index), amountMinor: -amount }));
    const total = -amounts.reduce((sum, amount) => sum + amount, 0);
    const shown = reduceSplit({ total, rows, nextKey: 0, mode: "amount" }, { type: "mode", mode: "percent" });
    return !openPercents(shown) && shown.rows.every((item) => item.percent >= 0);
  }));
});

void test("a label that a person changes makes the part theirs, and a note does not", () => {
  const start = { ...state(), rows: [{ ...row, subcategoryId: "u1" }] };
  const after = (event: Parameters<typeof reduceSplit>[1]) => reduceSplit(start, event).rows[0];
  const first = { ...row, subcategoryId: "u1" };
  const theirs = { ...first, source: "manual" };
  assert.deepEqual(after({ type: "category", key: "part-1", categoryId: "c2" }), { ...theirs, categoryId: "c2", subcategoryId: null });
  assert.deepEqual(after({ type: "subcategory", key: "part-1", subcategoryId: "u2" }), { ...theirs, subcategoryId: "u2" });
  assert.deepEqual(after({ type: "beneficiary", key: "part-1", beneficiaryId: "m1" }), { ...theirs, beneficiaryId: "m1" });
  assert.deepEqual(after({ type: "tags", key: "part-1", tagNames: ["a"] }), { ...theirs, tagNames: ["a"] });
  assert.deepEqual(after({ type: "scope", key: "part-1", scopeId: "s2" }), { ...theirs, scopeId: "s2" });
  assert.deepEqual(after({ type: "note", key: "part-1", note: "a" }), { ...first, note: "a" });
  assert.deepEqual(after({ type: "amount", key: "part-1", amountMinor: -1000 }), first);
});

void test("a new part takes what is left, until the engine takes no more parts", () => {
  const cut = reduceSplit(state(), { type: "amount", key: "part-1", amountMinor: -400 });
  assert.equal(reduceSplit(cut, { type: "add" }).rows[1]?.amountMinor, -600);
  const over = reduceSplit(state(), { type: "amount", key: "part-1", amountMinor: -1400 });
  assert.equal(reduceSplit(over, { type: "add" }).rows[1]?.amountMinor, 0);
  let full = state();
  for (let step = 0; step < MOST_PARTS + 3; step += 1) {
    full = reduceSplit(full, { type: "add" });
  }
  assert.equal(full.rows.length, MOST_PARTS);
  const other = reduceSplit(full, { type: "parts", rows: [{ ...row, amountMinor: -1000 }] });
  assert.deepEqual(other.rows.map((item) => item.amountMinor), [-1000]);
  assert.equal(full.rows.some((item) => item.key === other.rows[0]?.key), false);
});

void test("the cent that is left goes to the part that is owed the most of it", () => {
  assert.deepEqual(ratioShares(100, [1, 2]), [33, 67]);
  assert.deepEqual(ratioShares(-100, [1, 2]), [-33, -67]);
  assert.deepEqual(ratioShares(1000, [2, 3, 2]), [286, 428, 286]);
  assert.deepEqual(percentShares(150, [33, 33, 34]), [50, 49, 51]);
  assert.deepEqual(ratioShares(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(ratioShares(200, [1, 1, 1]), [67, 67, 66]);
});

void test("the percents of a split add up to 100, and the nearest one is rounded up", () => {
  const percents = (total: number, amounts: readonly number[]) => reduceSplit(
    { total, rows: amounts.map((amountMinor, index) => ({ ...row, key: `p${String(index)}`, amountMinor })), nextKey: 9, mode: "amount" },
    { type: "mode", mode: "percent" },
  ).rows.map((part) => part.percent);
  assert.deepEqual(percents(-300, [-100, -200]), [33, 67]);
  assert.deepEqual(percents(300, [100, 100, 100]), [34, 33, 33]);
  assert.deepEqual(percents(700, [200, 300, 200]), [29, 43, 28]);
});
