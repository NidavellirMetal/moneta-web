import assert from "node:assert/strict";
import { test } from "node:test";

import { ruleSentence } from "./ruleSentence.ts";

const words = {
  and: "e",
  or: "ou",
  not: (text: string) => `não ${text}`,
  clause: (field: string, op: string, value: unknown) => `${field} ${op} ${String(value)}`,
};

const a = { field: "a", op: "is", value: 1 };
const b = { field: "b", op: "is", value: 2 };
const c = { field: "c", op: "is", value: 3 };

void test("a group beside another condition has parentheses", () => {
  const say = (match: unknown) => ruleSentence(match, words);
  assert.equal(say({ all: [a] }), "a is 1");
  assert.equal(say({ all: [a, b] }), "a is 1 e b is 2");
  assert.equal(say({ all: [a, { any: [b, c] }] }), "a is 1 e (b is 2 ou c is 3)");
  assert.equal(say({ any: [a, { all: [b] }] }), "a is 1 ou b is 2");
  assert.equal(say({ not: { any: [a, b] } }), "não (a is 1 ou b is 2)");
  assert.equal(say({ all: [{ not: a }, b] }), "não a is 1 e b is 2");
});

void test("a condition that is not readable does not break the sentence", () => {
  assert.equal(ruleSentence(null, words), "  undefined");
  assert.equal(ruleSentence({ all: [{ field: 1, op: "is", value: "x" }] }, words), " is x");
});
