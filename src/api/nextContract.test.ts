import assert from "node:assert/strict";
import { test } from "node:test";

import { readSubcategories, readTotals } from "./nextContract.ts";

void test("a page of subcategories keeps the rows with an id and a code", () => {
  const page = readSubcategories({
    items: [
      { id: "u1", category_id: "c1", code: "super", label: { "pt-PT": "Supermercado", en: "Groceries" }, active: true },
      { id: "u2", category_id: "c1", code: "talho", label: { "pt-PT": "Talho" }, active: false },
      { id: "u3" },
      null,
    ],
    next_cursor: "more",
  });
  assert.deepEqual(page, {
    rows: [
      { id: "u1", categoryId: "c1", code: "super", label: { pt: "Supermercado", en: "Groceries" }, active: true },
      { id: "u2", categoryId: "c1", code: "talho", label: { pt: "Talho", en: "" }, active: false },
    ],
    next: "more",
  });
  assert.deepEqual(readSubcategories({ items: [], next_cursor: null }), { rows: [], next: null });
  assert.equal(readSubcategories({}), null);
  assert.equal(readSubcategories(null), null);
});

void test("the totals of a list are whole numbers or absent", () => {
  assert.deepEqual(readTotals({ count: 2, total_minor: -8460 }), { count: 2, totalMinor: -8460 });
  assert.equal(readTotals({ count: 2 }), null);
  assert.equal(readTotals({ count: 2.5, total_minor: 1 }), null);
  assert.equal(readTotals(null), null);
});
