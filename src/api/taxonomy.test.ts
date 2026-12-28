import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { isFailure } from "./outcome.ts";
import { taxonomyActions } from "./taxonomy.ts";

const LABEL = { "pt-PT": "Várias", en: "Other" };
const CATEGORY = { id: "c1", code: "varias", kind: "expense", budget_class: "discretionary", sort: 10, active: true, label: LABEL };
const SUB = { id: "s1", category_id: "c1", code: "outras", label: { "pt-PT": "Outras" }, active: true };
const TAG = { id: "g1", name: "viagemteste", kind: "trip" };
const MAP = { id: "l1", legacy_category: "Casa", legacy_label: "Renda", subcategory_id: "s1", tag_ids: [], applied: false };

const LISTS = {
  "GET /api/v1/categories": { items: [CATEGORY] },
  "GET /api/v1/categories/c1/subcategories": { items: [SUB], next_cursor: null },
  "GET /api/v1/tags": { items: [TAG] },
  "GET /api/v1/legacy-label-map": { items: [MAP] },
};

function engine(bodies: Readonly<Record<string, unknown>>, seen: Seen[] = []) {
  return taxonomyActions(record(fakeApi((request) => {
    const body = bodies[`${request.method} ${new URL(request.url).pathname}`];
    return body === undefined ? answer(404, { code: "not_found" }) : answer(200, body);
  }), seen));
}

void test("the tree reads the subcategories of every category, page by page", async () => {
  let asked = 0;
  const api = fakeApi((request) => {
    const url = new URL(request.url);
    if (!url.pathname.endsWith("/subcategories")) {
      return answer(200, { items: [CATEGORY] });
    }
    asked += 1;
    return answer(200, url.searchParams.get("cursor") === "n" ? { items: [{ ...SUB, id: "s2" }], next_cursor: "n" } : { items: [SUB], next_cursor: "n" });
  });
  const tree = await taxonomyActions(api).tree();
  assert.ok(!isFailure(tree));
  assert.deepEqual(tree.subcategories.map(({ id }) => id), ["s1", "s2"]);
  assert.equal(asked, 2);
});

void test("the tags and the old names are read page after page", async () => {
  const actions = taxonomyActions(fakeApi((request) => {
    const url = new URL(request.url);
    const [name, row] = url.pathname.endsWith("/tags") ? ["g", TAG] : ["l", MAP];
    if (url.pathname.includes("/categories")) {
      return answer(200, { items: [] });
    }
    return answer(200, url.searchParams.get("cursor") === null ? { items: [row], next_cursor: "2" } : { items: [{ ...row, id: `${name}2` }], next_cursor: null });
  }));
  const page = await actions.legacy();
  assert.ok(!isFailure(page));
  assert.deepEqual([page.tags.length, page.rows.length], [2, 2]);
  const tags = await actions.tags();
  assert.deepEqual(isFailure(tags) ? [] : tags.items.map(({ id }) => id), ["g1", "g2"]);
});

void test("a list that is missing is a failure", async () => {
  assert.ok(!isFailure(await engine(LISTS).legacy()));
  for (const missing of Object.keys(LISTS)) {
    assert.equal(codeOf(await engine({ ...LISTS, [missing]: undefined }).legacy()), "not_found", missing);
  }
  assert.equal(codeOf(await engine({ ...LISTS, "GET /api/v1/categories/c1/subcategories": undefined }).tree()), "not_found");
  assert.equal(codeOf(await engine({ "GET /api/v1/tags": {} }).tags()), "invalid_body");
});

void test("a change of a category sends only what it changes", async () => {
  const seen: Seen[] = [];
  const actions = engine({ "POST /api/v1/categories": {}, "PATCH /api/v1/categories/c1": {} }, seen);
  assert.equal(await actions.createCategory({ code: "varias", label: LABEL, kind: "expense", budget: "fixed", sort: 5 }), null);
  assert.equal(await actions.saveCategory({ id: "c1", label: LABEL, budget: "fixed", sort: 5 }), null);
  assert.equal(await actions.keepCategory("c1", false, true), null);
  assert.deepEqual(seen.map(({ body }) => body), [
    { code: "varias", label: LABEL, kind: "expense", budget_class: "fixed", sort: 5 },
    { label: LABEL, budget_class: "fixed", sort: 5 },
    { active: false },
  ]);
  assert.deepEqual(seen[2]?.query, { disable_rules: true });
  assert.equal(codeOf(await actions.keepCategory("c2", true, false)), "not_found");
});

void test("a subcategory keeps its code and its names with every change", async () => {
  const seen: Seen[] = [];
  const actions = engine({
    "POST /api/v1/categories/c1/subcategories": SUB,
    "PATCH /api/v1/subcategories/s1": SUB,
    "POST /api/v1/subcategories/s1:merge": SUB,
    "GET /api/v1/transactions": { items: [], count: 41, total_minor: -100 },
  }, seen);
  const row = { id: "s1", categoryId: "c1", code: "outras", active: true, label: { pt: "Outras", en: "" } };
  assert.equal(await actions.createSubcategory("c1", "outras", LABEL), null);
  assert.equal(await actions.saveSubcategory("s1", "outras", LABEL), null);
  assert.equal(await actions.keepSubcategory(row, false, false), null);
  assert.equal(await actions.keepSubcategory({ ...row, label: { pt: "Outras", en: "Others" } }, true, false), null);
  assert.equal(await actions.merge("s1", "s2"), null);
  assert.deepEqual(await actions.countLines("s1"), { count: 41, totalMinor: -100 });
  assert.deepEqual(seen.slice(0, 5).map(({ body }) => body), [
    { code: "outras", label: LABEL },
    { code: "outras", label: LABEL },
    { code: "outras", label: { "pt-PT": "Outras" }, active: false },
    { code: "outras", label: { "pt-PT": "Outras", en: "Others" }, active: true },
    { into_id: "s2" },
  ]);
  assert.deepEqual(seen[5]?.query, { limit: 1, subcategory_ids: ["s1"] });
});

void test("tags and old names are saved, and an apply says how many", async () => {
  const seen: Seen[] = [];
  const actions = engine({
    "POST /api/v1/tags": {},
    "PATCH /api/v1/tags/g1": {},
    "POST /api/v1/legacy-label-map": {},
    "PATCH /api/v1/legacy-label-map/l1": {},
    "POST /api/v1/legacy-label-map:apply": { applied: 2 },
  }, seen);
  assert.equal(await actions.createTag({ name: "viagemteste", kind: "trip" }), null);
  assert.equal(await actions.saveTag("g1", { name: "outra", kind: "event" }), null);
  assert.equal(await actions.createLegacy({ legacyCategory: "Casa", legacyLabel: "Renda" }), null);
  assert.equal(await actions.saveLegacy({ id: "l1", subcategoryId: "", tagIds: ["g1"] }), null);
  assert.equal(await actions.saveLegacy({ id: "l1", subcategoryId: "s1", tagIds: [] }), null);
  assert.deepEqual(await actions.applyLegacy(), { applied: 2 });
  assert.deepEqual(seen.slice(2, 5).map(({ body }) => body), [
    { legacy_category: "Casa", legacy_label: "Renda", tag_ids: [] },
    { subcategory_id: null, tag_ids: ["g1"] },
    { subcategory_id: "s1", tag_ids: [] },
  ]);
  assert.equal(codeOf(await engine({ "POST /api/v1/legacy-label-map:apply": {} }).applyLegacy()), "invalid_body");
});
