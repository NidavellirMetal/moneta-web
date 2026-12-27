import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseBasisPoints, parseWeight, percentText, readShares, readTemplate, readTemplates, templateFrom, templateProblem, type Share, type TemplatePart,
} from "./templates.ts";

const LABELS = { scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: [] };

function parts(...shares: readonly (readonly [Share, number])[]): readonly TemplatePart[] {
  return shares.map(([share, value]) => ({ ...LABELS, share, value }));
}

void test("a template keeps the number of each kind of part, and drops a kind it does not know", () => {
  const read = readTemplates({
    items: [{
      id: "t1",
      name: "Renda",
      parts: [
        { part: "fixed", minor: 1200, scope_code: "conjunta", category_code: "casa", subcategory_code: "renda", beneficiary_id: "m1", tags: ["fixo", 3] },
        { part: "percent", bp: 2500, scope_code: "ana", category_code: "casa" },
        { part: "remainder", minor: null, scope_code: "ana", category_code: "casa" },
        { part: "novelty", scope_code: "ana", category_code: "casa" },
      ],
    }, { id: "" }],
    next_cursor: "b",
  });
  assert.equal(read?.next, "b");
  assert.deepEqual(read.rows[0]?.parts, [
    { share: "fixed", value: 1200, scopeCode: "conjunta", categoryCode: "casa", subcategoryCode: "renda", beneficiaryId: "m1", tags: ["fixo"] },
    { share: "percent", value: 2500, scopeCode: "ana", categoryCode: "casa", subcategoryCode: null, beneficiaryId: null, tags: [] },
    { share: "remainder", value: 0, scopeCode: "ana", categoryCode: "casa", subcategoryCode: null, beneficiaryId: null, tags: [] },
  ]);
  assert.equal(read.rows.length, 1);
  assert.equal(readTemplates({}), null);
  assert.equal(readTemplate(null), null);
  assert.equal(readShares({}), null);
  assert.deepEqual(readShares({ allocations: [{ scope_code: "ana", category_code: "casa", amount_minor: -5 }] })?.map((share) => share.amountMinor), [-5]);
});

void test("a template that cannot cut every amount says why", () => {
  const cases: readonly (readonly [readonly TemplatePart[], string | null])[] = [
    [parts(["percent", 5000], ["percent", 5000]), null],
    [parts(["percent", 5000], ["remainder", 0]), null],
    [parts(["fixed", 100], ["ratio", 1], ["ratio", 2]), null],
    [parts(["percent", 5000]), "percent_sum"],
    [parts(["percent", 10001], ["remainder", 0]), "percent_sum"],
    [parts(["percent", 5000], ["ratio", 1]), "mixed_shares"],
    [parts(["remainder", 0], ["remainder", 0]), "two_remainders"],
    [[{ ...LABELS, scopeCode: "", share: "remainder", value: 0 }], "labels"],
  ];
  for (const [given, wanted] of cases) {
    assert.equal(templateProblem(given), wanted);
  }
});

void test("the parts of a line become a template whose last part takes the rest", () => {
  const shares = [-600, -300, -100].map((amountMinor) => ({ ...LABELS, amountMinor }));
  assert.deepEqual(templateFrom(shares, "percent").map((part) => [part.share, part.value]), [["percent", 6000], ["percent", 3000], ["remainder", 0]]);
  assert.deepEqual(templateFrom(shares, "fixed").map((part) => [part.share, part.value]), [["fixed", 600], ["fixed", 300], ["remainder", 0]]);
  assert.deepEqual(templateFrom(shares.map((share) => ({ ...share, amountMinor: 0 })), "percent").map((part) => part.value), [0, 0, 0]);
  assert.equal(templateProblem(templateFrom(shares, "percent")), null);
});

void test("a percent has at most two decimals, and a weight is a whole number", () => {
  assert.deepEqual(["33,33", "33.3", "100", "0", "100,01", "1,234", "", "x"].map(parseBasisPoints), [3333, 3330, 10000, 0, null, null, null, null]);
  assert.deepEqual(["1", "20", "0", "1,5", ""].map(parseWeight), [1, 20, null, null, null]);
  assert.deepEqual([3333, 3330, 5000, 5].map((value) => percentText(value, "pt-PT")), ["33,33", "33,3", "50", "0,05"]);
  assert.equal(percentText(3333, "en"), "33.33");
});
