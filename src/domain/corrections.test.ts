import assert from "node:assert/strict";
import { test } from "node:test";

import { correctionKey, correctionOf } from "./corrections.ts";
import type { ReviewCard } from "./review.ts";

const part = { scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: [], amountMinor: -1000, note: null, source: "rule" } as const;
const line: ReviewCard = {
  id: "line",
  groupId: null,
  description: "COMPRA LOJA CASA",
  valueDate: "2024-01-02",
  amountMinor: -1000,
  currency: "EUR",
  hash: "a".repeat(64),
  band: "high",
  defaultScope: false,
  duplicateOf: null,
  parts: [part],
};

void test("a correction is a new label on a line with one part", () => {
  assert.equal(correctionOf(line, line), null);
  const chosen = { ...line, parts: [{ ...part, scopeCode: "pessoal" }] };
  assert.deepEqual(correctionOf(line, chosen), { scopeCode: "pessoal", categoryCode: "varias", subcategoryCode: null });
  assert.equal(correctionOf(line, { ...line, parts: [part, part] }), null);
  assert.equal(correctionOf({ ...line, parts: [part, part] }, chosen), null);
  assert.equal(correctionOf({ ...line, parts: [] }, chosen), null);
  assert.equal(correctionOf(line, { ...line, parts: [] }), null);
});

void test("the sign of the amount keeps a refund apart from a purchase", () => {
  const correction = { scopeCode: "pessoal", categoryCode: "varias", subcategoryCode: null };
  assert.equal(correctionKey("loja", -1000, correction), correctionKey("loja", -5, correction));
  assert.notEqual(correctionKey("loja", -1000, correction), correctionKey("loja", 1000, correction));
});
