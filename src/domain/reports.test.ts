import assert from "node:assert/strict";
import { test } from "node:test";

import { readAnnual, readTags, readTrend, reportDays, reportHref, reportQuery, yearLines } from "./reports.ts";

const NOW = new Date(2099, 3, 2);
const pending = { count: 1, total_minor: -50 };

void test("an address says what the report shows, and a broken part of it gets the usual value", () => {
  const trend = reportQuery("/reports/trends?year=2098&dimension=merchant&key=loja+casa&years=3", NOW);
  assert.deepEqual(trend, { tab: "trends", year: "2098", dimension: "merchant", key: "loja casa", years: 3 });
  assert.deepEqual(reportQuery("/reports/annual", NOW), { tab: "annual", year: "2099", dimension: "category", key: "", years: 1 });
  assert.deepEqual(reportQuery("/reports/people?year=99&dimension=nope&years=9", NOW), { tab: "people", year: "2099", dimension: "category", key: "", years: 1 });
  assert.equal(reportQuery("/reports/tags?from=2097-01-01&to=2097-12-31", NOW).year, "2097");
  assert.equal(reportQuery("/reports/tags?year=0000", NOW).year, "2099");
});

void test("the year stays between the tabs, and the series only in the trends", () => {
  const query = reportQuery("/reports/trends?year=2098&dimension=tag&key=viagemteste&years=3", NOW);
  assert.equal(reportHref(query), "/reports/trends?year=2098&dimension=tag&key=viagemteste&years=3");
  assert.equal(reportHref({ ...query, key: "", years: 1 }), "/reports/trends?year=2098&dimension=tag");
  assert.equal(reportHref({ ...query, tab: "tags" }), "/reports/tags?year=2098");
  assert.deepEqual(reportQuery(reportHref(query), NOW), query);
});

void test("an overlay reads the two years before too", () => {
  assert.deepEqual(reportDays({ year: "2099", years: 1 }), { from: "2099-01-01", to: "2099-12-31" });
  assert.deepEqual(reportDays({ year: "2099", years: 3 }), { from: "2097-01-01", to: "2099-12-31" });
  assert.deepEqual(reportDays({ year: "0002", years: 3 }), { from: "0001-01-01", to: "0002-12-31" });
});

void test("each year is a line, the last one first, and a month to come has no value", () => {
  const points = ["2098-01", "2098-12", "2099-01", "2099-04", "2099-05"].map((period, index) => ({ period, amountMinor: index * 100 }));
  const [last, before, ...rest] = yearLines(points, "2099-04");
  assert.equal(rest.length, 0);
  assert.equal(last?.year, "2099");
  assert.deepEqual(last.values.slice(0, 6), [200, null, null, 300, null, null]);
  assert.equal(before?.year, "2098");
  assert.deepEqual([before.values[0], before.values[11]], [0, 100]);
});

void test("annual history drops a broken year and a broken category", () => {
  const annual = readAnnual({
    pending,
    years: [
      { year: 2099, total_minor: 2000, categories: [{ code: "varias", label: { "pt-PT": "Várias", en: "Other" }, amount_minor: 2000 }, { code: 1 }, null] },
      { year: "nope" },
    ],
  });
  assert.deepEqual(annual, {
    pendingCount: 1,
    pendingMinor: -50,
    years: [{ period: "2099", totalMinor: 2000, categories: [{ code: "varias", label: { pt: "Várias", en: "Other" }, amountMinor: 2000 }] }],
  });
  assert.equal(readAnnual({ years: [] }), null);
});

void test("trends and tags drop a broken row, and the largest tag comes first", () => {
  assert.deepEqual(readTrend({ pending, points: [{ period: "2099-04", amount_minor: 100 }, { amount_minor: 1 }] })?.points, [{ period: "2099-04", amountMinor: 100 }]);
  assert.equal(readTrend(null), null);
  const row = { kind: "trip", first: "2099-04-01", last: "2099-04-02" };
  const tags = readTags({ pending, tags: [{ ...row, name: "pequena", total_minor: 100 }, { ...row, name: "grande", total_minor: 900 }, {}] });
  assert.deepEqual(tags?.tags.map((tag) => tag.name), ["grande", "pequena"]);
  assert.equal(readTags({ pending, tags: "no" }), null);
});
