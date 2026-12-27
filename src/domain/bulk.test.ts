import assert from "node:assert/strict";
import { test } from "node:test";

import { CATALOG, part, row } from "../test/lines.ts";
import { bulkBody, planOf, relabeled, type LabelEdit } from "./bulk.ts";

const LABELS = { ...CATALOG, subcategories: [{ id: "u1", code: "farmacia", label: { pt: "Farmácia", en: "" } }], known: new Set(["c2"]) };
const ROWS = [
  row({ id: "a", amountMinor: -1200 }),
  row({ id: "b", amountMinor: -300, allocations: [part({ scopeId: "s2", tagIds: ["g1"] })] }),
  row({ id: "c", allocations: [part(), part({ id: "part-2" })] }),
];

function ids(edit: LabelEdit): readonly string[] {
  return planOf(ROWS, edit, CATALOG).rows.map((line) => line.id);
}

void test("a scope changes the lines that do not have it, with their sum", () => {
  const edit = { kind: "scope", scopeId: "s2" } as const;
  const plan = planOf(ROWS, edit, CATALOG);
  assert.deepEqual({ ...plan, rows: plan.rows.map((line) => line.id) }, {
    rows: ["a"], split: 1, same: 1, totalMinor: -1200, from: [{ scopeId: "s1", count: 1, totalMinor: -1200 }],
  });
  assert.deepEqual(bulkBody(plan, edit, LABELS), {
    ids: ["a"],
    scope_code: "ana",
    attestation: { by_scope: [{ scope_id: "s2", count: 1, total_minor: -1200 }], total_count: 1, total_minor: -1200 },
  });
  assert.equal(relabeled(row(), edit, CATALOG).allocations[0]?.scopeId, "s2");
  assert.equal(bulkBody(plan, { kind: "scope", scopeId: "" }, LABELS), null);
  const several = planOf([...ROWS, row({ id: "d" })], { kind: "scope", scopeId: "s9" }, CATALOG);
  assert.deepEqual(several.from, [{ scopeId: "s1", count: 2, totalMinor: -2200 }, { scopeId: "s2", count: 1, totalMinor: -300 }]);
});

void test("a category goes with its subcategory, or clears the one that was there", () => {
  const edit = { kind: "category", categoryId: "c2", subcategoryId: "u1" } as const;
  const plan = planOf(ROWS, edit, CATALOG);
  assert.deepEqual(bulkBody(plan, edit, LABELS), { ids: ["a", "b"], category_code: "saude", subcategory_code: "farmacia" });
  assert.deepEqual(bulkBody(plan, { ...edit, subcategoryId: null }, LABELS), { ids: ["a", "b"], category_code: "saude" });
  assert.equal(bulkBody(plan, { ...edit, subcategoryId: "gone" }, LABELS), null);
  const labeled = relabeled(row(), edit, CATALOG);
  assert.equal(labeled.allocations[0]?.subcategoryId, "u1");
  assert.equal(planOf([labeled], edit, CATALOG).same, 1);
  assert.equal(planOf([labeled], { ...edit, subcategoryId: null }, CATALOG).rows.length, 1);
});

void test("tags are added to the ones a line has, or take their place", () => {
  const add = { kind: "tags", names: ["viagemteste"], add: true } as const;
  assert.deepEqual(ids(add), ["a"]);
  assert.deepEqual(bulkBody(planOf(ROWS, add, CATALOG), add, LABELS), { ids: ["a"], add_tags: ["viagemteste"] });
  assert.equal(bulkBody(planOf(ROWS, add, CATALOG), { ...add, names: [] }, LABELS), null);
  const clear = { kind: "tags", names: [], add: false } as const;
  assert.deepEqual(ids(clear), ["b"]);
  assert.deepEqual(bulkBody(planOf(ROWS, clear, CATALOG), clear, LABELS), { ids: ["b"], tags: [] });
  const tagged = row({ allocations: [part({ tagIds: ["g1"] })] });
  assert.deepEqual(relabeled(tagged, { ...add, names: ["Férias & Sol"] }, CATALOG).allocations[0]?.tagIds, ["g1", "g2"]);
  assert.deepEqual(relabeled(tagged, { ...clear, names: ["Férias & Sol"] }, CATALOG).allocations[0]?.tagIds, ["g2"]);
});
