import assert from "node:assert/strict";
import { test } from "node:test";

import { aliasForm, aliasProblems, byRank } from "./alias.ts";

const ALIAS = { id: "a1", pattern: "LOJA*", regex: true, canonical: "Loja", priority: 10 };

void test("the form of a name begins with the stored one", () => {
  assert.deepEqual(aliasForm(ALIAS), { pattern: "LOJA*", canonical: "Loja", priority: "10", regex: true });
  assert.deepEqual(aliasProblems(aliasForm(ALIAS)), []);
  assert.deepEqual(aliasProblems(aliasForm(null)), ["pattern", "canonical"]);
});

void test("a value that the engine refuses is named", () => {
  const form = aliasForm(ALIAS);
  for (const priority of ["", "-1", "1001", "1.5", "dez"]) {
    assert.deepEqual(aliasProblems({ ...form, priority }), ["priority"], priority);
  }
  assert.deepEqual(aliasProblems({ ...form, pattern: "x".repeat(201), canonical: "x".repeat(81) }), ["pattern", "canonical"]);
  assert.deepEqual(aliasProblems({ ...form, pattern: "x".repeat(200), canonical: "x".repeat(80), priority: "1000" }), []);
});

void test("the highest number is the first that the engine tries", () => {
  const list = [ALIAS, { ...ALIAS, id: "a2", priority: 20 }, { ...ALIAS, id: "a3", pattern: "CAFE*" }];
  assert.deepEqual(byRank(list).map((alias) => alias.id), ["a2", "a3", "a1"]);
});
