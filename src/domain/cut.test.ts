import assert from "node:assert/strict";
import { test } from "node:test";

import { CATALOG, part, row } from "../test/lines.ts";
import { cutBody } from "./cut.ts";

void test("a cut keeps the tags and the note of the line, and says where the money goes", () => {
  const share = { scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: ["Férias & Sol"] };
  const line = row({ allocations: [part({ note: "Metade", tagIds: ["g1"] })] });
  const body = cutBody(line, [{ ...share, amountMinor: -400 }, { ...share, scopeCode: "ana", amountMinor: -600 }], CATALOG);
  assert.ok(body !== null);
  assert.deepEqual(body.allocations.map((item) => [item.amount_minor, item.note, item.tags, item.source]), [
    [-400, "Metade", ["Férias & Sol", "viagemteste"], "manual"], [-600, null, ["Férias & Sol", "viagemteste"], "manual"],
  ]);
  assert.deepEqual(body.attestation, {
    by_scope: [{ scope_id: "s1", count: 1, total_minor: -400 }, { scope_id: "s2", count: 1, total_minor: -600 }], total_count: 1, total_minor: -1000,
  });
  const alone = cutBody(line, [{ ...share, amountMinor: -1000 }], CATALOG);
  assert.ok(alone !== null);
  assert.equal(alone.attestation, null);
});

void test("a line with a tag that is not known is not cut, because the tag would be lost", () => {
  const share = { scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: [], amountMinor: -1000 };
  assert.equal(cutBody(row({ allocations: [part({ tagIds: ["g1", "gone"] })] }), [share], CATALOG), null);
});
