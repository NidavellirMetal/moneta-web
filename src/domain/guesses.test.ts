import assert from "node:assert/strict";
import { test } from "node:test";

import { guessOf } from "./guesses.ts";

void test("a guess without a subcategory has none, also when the engine marks it with a star", () => {
  assert.deepEqual(["casa", "casa|", "casa|*", "casa|renda"].map((code) => guessOf({ code, percent: 70 }).subcategoryCode), [null, null, null, "renda"]);
});
