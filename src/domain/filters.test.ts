import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { EVERY_LINE, filterQuery, lineHref, lineQuery, listHref, periodOf, PERIODS, periodSpan, readFilter, viewQuery, type LineFilter } from "./filters.ts";
import { splitPath } from "./privateQuery.ts";

const FULL: LineFilter = {
  q: "café & loja",
  from: "2099-04-01",
  to: "2099-04-30",
  scope: "s1",
  category: "c1",
  subcategory: "u1",
  account: "a1",
  tag: "g1",
  source: "rule",
  kind: "fee",
  min: "-5000",
  max: "0",
  split: "yes",
  linked: "no",
  by: "me",
  import: "b1",
};

void test("an address keeps every filter, for the list and for an open line", () => {
  assert.deepEqual(readFilter(listHref(FULL)), FULL);
  assert.deepEqual(readFilter(lineHref("t1", FULL)), FULL);
  assert.equal(lineHref("t1", EVERY_LINE), "/transactions/t1");
  assert.equal(listHref(EVERY_LINE), "/transactions");
  assert.equal(filterQuery({ ...EVERY_LINE, scope: "s1" }), "scope=s1");
});

void test("a value of the wrong shape does not filter", () => {
  const path = "/transactions?q=++&from=soon&to=2099-4-1&scope=a%20b&min=1.5&max=x&split=maybe&linked=1&by=other&page=2";
  assert.deepEqual(readFilter(path), EVERY_LINE);
});

void test("the search text stays out of the address bar and of a view", () => {
  assert.equal(splitPath(listHref(FULL)).url.includes("caf"), false);
  assert.equal(viewQuery(FULL).includes("q="), false);
  assert.ok(viewQuery(FULL).startsWith("from=2099-04-01"));
});

void test("the request names each filter as the engine does", () => {
  assert.deepEqual(lineQuery(EVERY_LINE, "u1", null, 50), { limit: 50 });
  assert.deepEqual(lineQuery(FULL, "u1", "next", 50), {
    limit: 50,
    cursor: "next",
    q: "café & loja",
    from: "2099-04-01",
    to: "2099-04-30",
    kind: "fee",
    source: "rule",
    amount_min: -5000,
    amount_max: 0,
    has_split: true,
    linked: false,
    account_ids: ["a1"],
    scope_ids: ["s1"],
    category_ids: ["c1"],
    subcategory_ids: ["u1"],
    tag_ids: ["g1"],
    confirmed_by: "u1",
    batch_id: "b1",
  });
});

void test("a span has a name when it is one of the usual ones", async () => {
  assert.deepEqual(periodSpan("last_month", "2099-01-15"), { from: "2098-12-01", to: "2098-12-31" });
  assert.deepEqual(periodSpan("last_year", "2099-01-15"), { from: "2098-01-01", to: "2098-12-31" });
  assert.equal(periodOf({ from: "2099-01-02", to: "2099-01-31" }, "2099-01-15"), "other");
  assert.equal(periodOf({ from: "2099-01-02", to: "" }, "2099-01-15"), "other");
  await fc.assert(fc.property(fc.constantFrom(...PERIODS), fc.integer({ min: 1, max: 12 }), (id, month) => {
    const today = `2099-${String(month).padStart(2, "0")}-10`;
    assert.equal(periodOf(periodSpan(id, today), today), id);
  }));
});
