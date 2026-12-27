import assert from "node:assert/strict";
import { test } from "node:test";

import { readReviewPage, type ReviewCard } from "./review.ts";
import {
  BULK_LIMIT,
  labelKey,
  listed,
  needsThought,
  NEW_VISIT,
  pageRows,
  reduceVisit,
  selectList,
  tableRows,
  tabHref,
  tabOf,
} from "./reviewQueue.ts";

const HASH = "a".repeat(64);

function row(id: string, over: Partial<ReviewCard> = {}): ReviewCard {
  return {
    id,
    groupId: null,
    description: `LOJA TESTE ${id}`,
    valueDate: "2099-01-10",
    amountMinor: -1000,
    currency: "EUR",
    hash: HASH,
    band: "high",
    defaultScope: false,
    duplicateOf: null,
    parts: [{ scopeCode: "conjunta", categoryCode: "casa", subcategoryCode: null, beneficiaryId: null, tags: [], amountMinor: -1000, note: null, source: "rule" }],
    ...over,
  };
}

const ids = (rows: readonly ReviewCard[]) => rows.map((item) => item.id);

void test("the address names the list and keeps the import", () => {
  assert.equal(tabOf("/review?tab=aside"), "aside");
  assert.equal(tabOf("/review?tab=other"), null);
  assert.equal(tabOf("/review"), null);
  assert.equal(tabHref("", "high"), "/review?tab=high");
  assert.equal(tabHref("b1", "decide"), "/review?batch=b1&tab=decide");
});

void test("a page keeps the order of the engine, with a group under its purchase", () => {
  const rows = [
    row("undated", { valueDate: "" }),
    row("fee", { groupId: "buy", valueDate: "2099-01-20" }),
    row("new", { valueDate: "2099-01-15" }),
    row("buy", { groupId: "buy", valueDate: "2099-01-05" }),
    row("old", { valueDate: "2099-01-01" }),
  ];
  assert.deepEqual(ids(pageRows(rows, ["high"])), ["undated", "buy", "fee", "new", "old"]);
});

void test("a group is shown in the list of its purchase only", () => {
  const rows = [row("buy", { groupId: "buy", band: "low" }), row("fee", { groupId: "buy", band: "high" }), row("one")];
  assert.deepEqual(ids(pageRows(rows, ["high"])), ["one"]);
  assert.deepEqual(ids(pageRows(rows, ["medium", "low"])), ["buy", "fee"]);
  assert.deepEqual(ids(pageRows(rows, null)), ["buy", "fee", "one"]);
});

void test("a visit saves, edits, removes, and returns rows without reading again", () => {
  const rows = [row("a"), row("b"), row("a")];
  const edited = row("a", { description: "edited" });
  let visit = reduceVisit(NEW_VISIT, { type: "edit", card: edited });
  assert.deepEqual(ids(listed(rows, visit).cards), ["a", "b"]);
  assert.equal(listed(rows, visit).cards[0]?.description, "edited");
  assert.equal(listed(rows, visit).stored[0]?.description, "LOJA TESTE a");
  visit = reduceVisit(visit, { type: "keep", card: row("a", { description: "saved" }) });
  assert.equal(listed(rows, visit).cards[0]?.description, "saved");
  assert.equal(listed(rows, visit).stored[0]?.description, "saved");
  visit = reduceVisit(visit, { type: "leave", ids: ["a"] });
  assert.deepEqual(ids(listed(rows, visit).cards), ["b"]);
  visit = reduceVisit(visit, { type: "return", ids: ["a"] });
  assert.deepEqual(ids(listed(rows, visit).cards), ["a", "b"]);
  assert.equal(reduceVisit(visit, { type: "reset" }), NEW_VISIT);
});

void test("a line needs thought when it is a duplicate, a default, edited, or incomplete", () => {
  const plain = row("a");
  assert.equal(needsThought(plain, [plain]), false);
  assert.equal(needsThought(row("a", { duplicateOf: "x" }), [plain]), true);
  assert.equal(needsThought(row("a", { defaultScope: true }), [plain]), true);
  assert.equal(needsThought(row("a", { parts: [] }), []), true);
  const [part] = plain.parts;
  assert.ok(part !== undefined);
  assert.equal(needsThought(row("a", { parts: [{ ...part, categoryCode: "lazer" }] }), [plain]), true);
});

void test("selecting a list takes whole eligible groups, up to the limit", () => {
  const many = Array.from({ length: BULK_LIMIT - 1 }, (_, index) => row(`r${String(index)}`));
  const rows = [...many, row("buy", { groupId: "buy" }), row("fee", { groupId: "buy" }), row("last"), row("over")];
  const chosen = selectList(rows, () => true);
  assert.equal(chosen.has("buy"), false);
  assert.equal(chosen.has("last"), true);
  assert.equal(chosen.has("over"), false);
  assert.equal(chosen.size, BULK_LIMIT);
  assert.deepEqual([...selectList([row("buy", { groupId: "buy" }), row("fee", { groupId: "buy", defaultScope: true })], (item) => !item.defaultScope)], []);
});

void test("the table has one line for a group, labelled by its one part", () => {
  const table = tableRows([row("fee", { groupId: "buy" }), row("buy", { groupId: "buy" })]);
  assert.deepEqual(table.map((item) => [item.head.id, ids(item.members)]), [["buy", ["fee"]]]);
  assert.deepEqual(labelKey(row("a")), { scope: "conjunta", category: "casa" });
  assert.equal(labelKey(row("a", { parts: [] })), null);
});

void test("a page of another status keeps those rows and why they left", () => {
  const items = [{ id: "s", status: "skipped", skip_reason: "not_ours" }, { id: "p", status: "pending" }];
  assert.deepEqual(readReviewPage({ items }, "skipped").map((item) => [item.id, item.skipReason]), [["s", "not_ours"]]);
  assert.deepEqual(ids(readReviewPage({ items })), ["p"]);
});
