import assert from "node:assert/strict";
import { test } from "node:test";

import {
  budgetsFor,
  codeFor,
  inOrder,
  labelBody,
  missingEnglish,
  nextSort,
  parseSort,
  readApplied,
  readCategories,
  readLegacy,
  readSubcategoryPage,
  readTags,
  ruleNames,
  tagKind,
  TAXONOMY_TABS,
  taxonomyHref,
  taxonomyTab,
  type TaxCategory,
} from "./taxonomy.ts";

void test("each part of the page has its own address", () => {
  assert.deepEqual(TAXONOMY_TABS.map((tab) => taxonomyTab(`${taxonomyHref(tab)}?x=1`)), TAXONOMY_TABS);
  assert.equal(taxonomyTab("/categories"), "categories");
});

void test("a category has a place in the order, and a new one comes last", () => {
  const at = (code: string, sort: number): TaxCategory => ({ id: code, code, kind: "expense", budget: "fixed", sort, active: true, label: { pt: code, en: "" } });
  const rows = [at("b", 20), at("c", 10), at("a", 20)];
  assert.deepEqual(inOrder(rows).map(({ code }) => code), ["c", "a", "b"]);
  assert.deepEqual([nextSort([]), nextSort(rows), nextSort([at("a", 10_000)])], [10, 30, 10_000]);
  assert.deepEqual([" 5 ", "0", "10000", "10001", "-1", "1.5", "", "x"].map(parseSort), [5, 0, 10_000, null, null, null, null, null]);
});

void test("a code starts with a letter, and a taken one gets a number", () => {
  const taken = new Set(["saude", "saude_2"]);
  assert.deepEqual(["Saúde", "2 rodas", "Água & Luz", "!"].map((name) => codeFor(name, taken)), ["saude_3", "c_2_rodas", "agua_luz", "c_"]);
});

void test("a page of subcategories names the next one", () => {
  const row = { id: "s1", category_id: "c1", code: "farmacia", label: { "pt-PT": "Farmácia", en: "Pharmacy" } };
  assert.deepEqual(readSubcategoryPage({ items: [row, { id: "s2" }, { ...row, id: "s3", active: false }], next_cursor: "n" }), {
    rows: [
      { id: "s1", categoryId: "c1", code: "farmacia", active: true, label: { pt: "Farmácia", en: "Pharmacy" } },
      { id: "s3", categoryId: "c1", code: "farmacia", active: false, label: { pt: "Farmácia", en: "Pharmacy" } },
    ],
    next: "n",
  });
  assert.equal(readSubcategoryPage({ items: [] })?.next, null);
  assert.equal(readSubcategoryPage({}), null);
});

void test("kinds and budgets stay inside the engine sets", () => {
  assert.equal(tagKind("person"), "person");
  assert.equal(tagKind("nope"), "other");
  assert.deepEqual(budgetsFor("expense"), ["fixed", "discretionary"]);
  assert.deepEqual(budgetsFor("income"), ["none"]);
  assert.equal(missingEnglish({ pt: "Várias", en: "  " }), true);
  assert.equal(missingEnglish({ pt: "Várias", en: "Other" }), false);
});

void test("a label omits blank English and a blank Portuguese is refused", () => {
  assert.equal(labelBody("  ", "Other"), null);
  assert.deepEqual(labelBody(" Várias ", "  "), { "pt-PT": "Várias" });
  assert.deepEqual(labelBody("Várias", "Other"), { "pt-PT": "Várias", en: "Other" });
});

void test("a category page keeps a complete row", () => {
  const categories = readCategories({
    items: [
      "no",
      { id: "cat-1", code: "varias", kind: "expense", budget_class: "discretionary", sort: 1, active: true, label: { "pt-PT": "Várias" } },
      { code: "casa" },
      { id: "cat-2", code: "casa", sort: 1.5 },
      { id: "cat-3", code: "casa", sort: 2, kind: "income", label: "no" },
      { id: "cat-4", code: "casa", sort: 2, kind: "loan" },
    ],
  });
  assert.ok(categories !== null);
  const first = categories[0];
  assert.ok(first !== undefined);
  assert.equal(first.label.en, "");
  assert.equal(first.active, true);
  assert.equal(categories.length, 2);
  assert.equal(categories[1]?.budget, "none");
  assert.equal(readCategories({}), null);
  assert.equal(readCategories(null), null);
  assert.equal(readCategories([]), null);
});

void test("a tag page drops a blank name", () => {
  const tags = readTags({ items: [{ id: "tag-1", name: "viagemteste", kind: "trip" }, { id: "tag-2", name: "" }, { id: 1 }] });
  assert.ok(tags !== null);
  assert.equal(tags.length, 1);
  assert.equal(readTags({ items: "no" }), null);
});

void test("a legacy page keeps string tag ids", () => {
  const legacy = readLegacy({
    items: [
      { id: "map-1", legacy_category: "Despesas Várias", legacy_label: "Detalhe", subcategory_id: null, tag_ids: ["tag-1", 2], applied: false },
      { id: "map-2" },
    ],
  });
  assert.ok(legacy !== null);
  const first = legacy[0];
  assert.ok(first !== undefined);
  assert.equal(first.subcategoryId, "");
  assert.deepEqual(first.tagIds, ["tag-1"]);
  assert.equal(first.applied, false);
  assert.equal(readLegacy({ items: null }), null);
});

void test("an apply count and rule names come off the problem body", () => {
  assert.equal(readApplied({ applied: 2 }), 2);
  assert.equal(readApplied({ applied: 1.5 }), null);
  assert.equal(readApplied(null), null);
  assert.equal(readApplied([]), null);
  assert.deepEqual(ruleNames({ rules: [{ name: "Regra teste" }, { name: "" }, "no", null] }), ["Regra teste"]);
  assert.deepEqual(ruleNames({}), []);
  assert.deepEqual(ruleNames(null), []);
});
