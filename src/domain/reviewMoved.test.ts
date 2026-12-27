import assert from "node:assert/strict";
import { test } from "node:test";

import type { ReviewCard } from "./review.ts";
import { changeOf, movedSince } from "./reviewMoved.ts";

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
  parts: [{ scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: [], amountMinor: -1000, note: null, source: "rule" }],
};

void test("a new hash is a change and a missing line is gone", () => {
  const other = { ...line, id: "other" };
  const moved = { ...line, hash: "b".repeat(64) };
  assert.deepEqual(movedSince([line, other], [moved], ["line", "other"]), { changed: [moved], gone: ["other"] });
  assert.deepEqual(movedSince([line], [line], ["line"]), { changed: [], gone: [] });
});

void test("a change says whether the person had chosen their own labels", () => {
  const part = line.parts[0];
  assert.ok(part !== undefined);
  const mine = { ...line, hash: "b".repeat(64), parts: [{ ...part, scopeCode: "pessoal" }] };
  assert.equal(changeOf(line, line, mine).kept, false);
  assert.equal(changeOf(line, mine, line).kept, true);
});
