import assert from "node:assert/strict";
import { test } from "node:test";

import { guessName } from "./guesses.ts";
import { readWhy } from "./reviewWhy.ts";

void test("an explanation keeps the rule, the history, and what the model finds likely", () => {
  const why = readWhy({
    step: "model",
    linker: null,
    rule_id: "r1",
    rule_name: "Supermercado",
    history: { count: 12, share: "0.917" },
    model: { scopes: [["conjunta", "0.900"]], labels: [["lazer|cinema", "0.620"], ["casa", "0.210"]] },
  });
  assert.deepEqual(why, {
    step: "model",
    linker: "",
    rule: { id: "r1", name: "Supermercado" },
    history: { same: 11, total: 12 },
    percent: 62,
    guesses: [
      { categoryCode: "lazer", subcategoryCode: "cinema", percent: 62 },
      { categoryCode: "casa", subcategoryCode: null, percent: 21 },
    ],
  });
});

void test("a missing explanation is null, and a short one has empty facts", () => {
  assert.equal(readWhy(null), null);
  const short = readWhy({ step: "rule", rule_id: "r1", rule_name: null, history: { count: "x", share: "1" } });
  assert.deepEqual([short?.rule, short?.history, short?.percent, short?.guesses.length], [null, null, null, 0]);
});

void test("a guess is named by its category and subcategory, or by its code", () => {
  const categories = [{ id: "c1", code: "lazer", label: { pt: "Lazer", en: "Leisure" } }];
  const subcategories = [{ id: "u1", categoryId: "c1", code: "cinema", label: { pt: "Cinema", en: "Films" } }];
  assert.equal(guessName({ categoryCode: "lazer", subcategoryCode: "cinema" }, categories, subcategories, "en"), "Leisure › Films");
  assert.equal(guessName({ categoryCode: "lazer", subcategoryCode: "outro" }, categories, subcategories, "pt-PT"), "Lazer › outro");
  assert.equal(guessName({ categoryCode: "nova", subcategoryCode: null }, categories, subcategories, "pt-PT"), "nova");
});
