import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import { refused, type Failure } from "../../api/outcome.ts";
import type { LegacyPage, TaxonomyActions } from "../../api/taxonomy.ts";
import type { LegacyMap, TaxCategory, TaxSubcategory, TaxTag } from "../../domain/taxonomy.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, write } from "../../test/roles.ts";
import { TaxonomyScreen } from "./TaxonomyScreen.tsx";

const HEALTH: TaxCategory = { id: "c1", code: "saude", kind: "expense", budget: "discretionary", sort: 20, active: true, label: { pt: "Saúde", en: "Health" } };
const HOUSE: TaxCategory = { id: "c2", code: "casa", kind: "expense", budget: "fixed", sort: 10, active: true, label: { pt: "Casa", en: "" } };
const PAY: TaxCategory = { id: "c3", code: "salario", kind: "income", budget: "none", sort: 30, active: false, label: { pt: "Salário", en: "Pay" } };
const sub = (id: string, code: string, en: string, active = true): TaxSubcategory => ({ id, categoryId: "c1", code, active, label: { pt: en, en } });
const SUBS = [sub("s1", "farmacia", "Pharmacy"), sub("s2", "dentista", "Dentist"), sub("s3", "otica", "Optician", false)];
const TRIP: TaxTag = { id: "g1", name: "viagemteste", kind: "trip" };
const OLD: LegacyMap = { id: "l1", legacyCategory: "Saude", legacyLabel: "Farm", subcategoryId: "", tagIds: ["g1"], applied: false };
const DONE: LegacyMap = { ...OLD, id: "l2", legacyLabel: "Dent", subcategoryId: "s2", applied: true };
const READY: LegacyMap = { ...DONE, id: "l3", legacyLabel: "Outra", applied: false };
const PAGE: LegacyPage = { categories: [HEALTH, HOUSE, PAY], subcategories: SUBS, tags: [TRIP], rows: [OLD, DONE, READY] };

interface Sent {
  readonly name: string;
  readonly args: readonly unknown[];
}

async function open(context: TestContext, path: string, { page = PAGE, answers = {}, load = {} }: {
  readonly page?: LegacyPage;
  /** What a change answers, by its name. Without one it is a success. */
  readonly answers?: Readonly<Record<string, (args: readonly unknown[]) => Failure | null>>;
  readonly load?: Partial<TaxonomyActions>;
} = {}) {
  const sent: Sent[] = [];
  const change = (name: string) => (...args: readonly unknown[]) => {
    sent.push({ name, args });
    return Promise.resolve(answers[name]?.(args) ?? null);
  };
  const actions: TaxonomyActions = {
    tree: () => Promise.resolve(page),
    tags: () => Promise.resolve({ items: page.tags }),
    legacy: () => Promise.resolve(page),
    countLines: () => Promise.resolve({ count: 41 }),
    applyLegacy: () => { sent.push({ name: "applyLegacy", args: [] }); return Promise.resolve({ applied: 1 }); },
    createCategory: change("createCategory"),
    saveCategory: change("saveCategory"),
    keepCategory: change("keepCategory"),
    createSubcategory: change("createSubcategory"),
    saveSubcategory: change("saveSubcategory"),
    keepSubcategory: change("keepSubcategory"),
    merge: change("merge"),
    createTag: change("createTag"),
    saveTag: change("saveTag"),
    createLegacy: change("createLegacy"),
    saveLegacy: change("saveLegacy"),
    ...load,
  };
  const visited: string[] = [];
  const view = await renderWithLocale(createElement(TaxonomyScreen, { path, actions, onNavigate: (to) => { visited.push(to); } }), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  await act(async () => { await Promise.resolve(); });
  const { t } = await createI18n("en");
  const save = () => click(byRole(view.host, "button", t("kit.save")));
  return { host: view.host, t, sent, visited, save };
}

const IN_USE = refused(409, "referenced_by_rules", { rules: [{ name: "Regra teste" }] });

void test("the categories follow their order, and only an expense has a colour", async (context) => {
  const { host, t, visited } = await open(context, "/categories");
  const lines = [...byRole(host, "list", t("tax.categories")).children];
  assert.deepEqual(lines.map((line) => line.querySelector(".lines-main > span")?.textContent), ["Casa", "Health", "Pay"]);
  assert.deepEqual(lines.map((line) => line.querySelector(".swatch text")?.textContent), ["1", "2", undefined]);
  assert.match(lines[0]?.textContent ?? "", /casa · Expense · Fixed · order 10.*No English/u);
  assert.match(lines[2]?.textContent ?? "", /Archived/u);
  await click(byRole(host, "link", t("tax.tags")));
  assert.deepEqual(visited, ["/categories/tags"]);
});

void test("the filter keeps the ones without an English name", async (context) => {
  const { host, t } = await open(context, "/categories");
  await click(byRole(host, "checkbox", t("tax.missing")));
  assert.equal(byRole(host, "list", t("tax.categories")).children.length, 1);
  const named = await open(context, "/categories", { page: { ...PAGE, categories: [HEALTH] } });
  await click(byRole(named.host, "checkbox", t("tax.missing")));
  assert.equal(textByTestId(named.host, "tax-empty"), t("tax.none_missing"));
});

void test("a new category comes last, and its code is made of its name", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories");
  await click(byRole(host, "button", t("tax.new")));
  await write(byRole(host, "textbox", t("tax.sort")), "x");
  await save();
  assert.equal(sent.length, 0);
  await write(byRole(host, "textbox", t("tax.pt")), "Saúde");
  await write(byRole(host, "textbox", t("tax.sort")), "40");
  await write(byRole(host, "combobox", t("tax.kind")), "income");
  assert.equal(allByRole(host, "combobox", t("tax.budget")).length, 0);
  await save();
  assert.deepEqual(sent[0]?.args, [{ code: "saude_2", label: { "pt-PT": "Saúde" }, kind: "income", budget: "none", sort: 40 }]);
});

void test("an edit keeps the kind, and changes the names, the class, and the order", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories");
  await click(byRole(host, "button", t("tax.edit_name", { name: "Casa" })));
  assert.equal(allByRole(host, "combobox", t("tax.kind")).length, 0);
  await write(byRole(host, "textbox", t("tax.en")), "Home");
  await write(byRole(host, "combobox", t("tax.budget")), "discretionary");
  await save();
  assert.deepEqual(sent[0], { name: "saveCategory", args: [{ id: "c2", label: { "pt-PT": "Casa", en: "Home" }, budget: "discretionary", sort: 10 }] });
});

void test("an archive names the rules first, and then turns them off", async (context) => {
  const { host, t, sent } = await open(context, "/categories", { answers: { keepCategory: ([, , disable]) => disable === true ? null : IN_USE } });
  await click(byRole(host, "button", t("tax.archive_name", { name: "Health" })));
  await click(byRole(byRole(host, "dialog"), "button", t("tax.archive")));
  assert.match(textByTestId(host, "tax-archiving"), /Regra teste/u);
  await click(byRole(host, "button", t("tax.archive_rules")));
  assert.deepEqual(sent.map(({ args }) => args), [["c1", false, false], ["c1", false, true]]);
  assert.equal(allByRole(host, "dialog").length, 0);
});

void test("what is archived comes back, and a refusal says why", async (context) => {
  const { host, t, sent } = await open(context, "/categories", { answers: { keepSubcategory: () => refused(409, "conflict") } });
  await click(byRole(host, "button", t("tax.restore_name", { name: "Pay" })));
  assert.deepEqual(sent[0], { name: "keepCategory", args: ["c3", true, false] });
  await click(byRole(host, "button", t("tax.restore_name", { name: "Optician" })));
  assert.deepEqual(sent[1]?.args, [SUBS[2], true, false]);
  assert.notEqual(textByTestId(host, "tax-restore-error"), "");
});

void test("a subcategory is added, renamed, and archived", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories");
  await click(byRole(host, "button", t("tax.new_sub_in", { name: "Health" })));
  await write(byRole(host, "textbox", t("tax.pt")), "Farmácia");
  await save();
  await click(byRole(host, "button", t("tax.edit_name", { name: "Dentist" })));
  await write(byRole(host, "textbox", t("tax.pt")), "Dentes");
  await save();
  await click(byRole(host, "button", t("tax.archive_name", { name: "Dentist" })));
  await click(byRole(byRole(host, "dialog"), "button", t("tax.archive")));
  assert.deepEqual(sent.map(({ args }) => args), [
    ["c1", "farmacia_2", { "pt-PT": "Farmácia" }],
    ["s2", "dentista", { "pt-PT": "Dentes", en: "Dentist" }],
    [SUBS[1], false, false],
  ]);
});

void test("a merge says how many transactions move, and waits for a choice", async (context) => {
  const { host, t, sent } = await open(context, "/categories");
  await click(byRole(host, "button", t("tax.merge_name", { name: "Pharmacy" })));
  await act(async () => { await Promise.resolve(); });
  const dialog = byRole(host, "dialog");
  await click(byRole(dialog, "button", t("tax.merge")));
  assert.equal(sent.length, 0);
  const into = byRole(dialog, "combobox", t("tax.merge_into"));
  assert.deepEqual([...into.querySelectorAll("option")].map((option) => option.value), ["", "s2"]);
  await write(into, "s2");
  assert.equal(textByTestId(host, "tax-merge-count"), t("tax.merge_count", { count: 41, name: "Pharmacy", into: "Dentist" }));
  await click(byRole(dialog, "button", t("tax.merge")));
  assert.deepEqual(sent, [{ name: "merge", args: ["s1", "s2"] }]);
});

void test("a merge without its count cannot start", async (context) => {
  const { host, t, sent } = await open(context, "/categories", { load: { countLines: () => Promise.resolve(refused(500, "internal_error")) } });
  await click(byRole(host, "button", t("tax.merge_name", { name: "Pharmacy" })));
  await act(async () => { await Promise.resolve(); });
  await write(byRole(host, "combobox", t("tax.merge_into")), "s2");
  await click(byRole(byRole(host, "dialog"), "button", t("tax.merge")));
  assert.equal(sent.length, 0);
  assert.notEqual(textByTestId(host, "tax-merge-count-error"), "");
});

void test("a tag is added and changed", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories/tags");
  await click(byRole(host, "button", t("tax.tag_new")));
  await save();
  assert.equal(sent.length, 0);
  await write(byRole(host, "textbox", t("tax.name")), " outra ");
  await write(byRole(host, "combobox", t("tax.kind")), "event");
  await save();
  await click(byRole(host, "button", t("tax.edit_name", { name: "viagemteste" })));
  await write(byRole(host, "textbox", t("tax.name")), "viagem");
  await save();
  assert.deepEqual(sent.map(({ args }) => args), [[{ name: "outra", kind: "event" }], ["g1", { name: "viagem", kind: "trip" }]]);
  const none = await open(context, "/categories/tags", { page: { ...PAGE, tags: [] } });
  assert.match(textByTestId(none.host, "tags-empty"), /no tags yet/u);
});

void test("an old name gets a subcategory by name, and tags", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories/legacy");
  const lines = allByRole(byRole(host, "list", t("tax.legacy")), "listitem").map((line) => line.textContent);
  assert.match(lines[0] ?? "", /Saude · Farm.*nothing chosen yet/u);
  assert.match(lines[1] ?? "", /is now Health · Dentist, viagemteste.*Handled/u);
  await click(byRole(host, "button", t("tax.edit_name", { name: "Saude · Farm" })));
  await write(byRole(host, "combobox", t("tax.legacy_target")), "s1");
  await click(byRole(host, "checkbox", "viagemteste"));
  await save();
  assert.deepEqual(sent[0]?.args, [{ id: "l1", subcategoryId: "s1", tagIds: [] }]);
  await click(byRole(host, "button", t("tax.edit_name", { name: "Saude · Outra" })));
  await click(byRole(host, "checkbox", "viagemteste"));
  await click(byRole(host, "checkbox", "viagemteste"));
  await save();
  assert.deepEqual(sent[1]?.args, [{ id: "l3", subcategoryId: "s2", tagIds: ["g1"] }]);
});

void test("only an old name that has a choice is marked", async (context) => {
  const { host, t, sent } = await open(context, "/categories/legacy");
  await click(byRole(host, "button", t("tax.apply", { count: 1 })));
  assert.deepEqual(sent.map(({ name }) => name), ["applyLegacy"]);
  const none = await open(context, "/categories/legacy", { page: { ...PAGE, rows: [OLD, DONE] } });
  await click(byRole(none.host, "button", t("tax.apply", { count: 0 })));
  assert.deepEqual(none.sent, []);
  const failed = await open(context, "/categories/legacy", { load: { applyLegacy: () => Promise.resolve(refused(500, "internal_error")) } });
  await click(byRole(failed.host, "button", t("tax.apply", { count: 1 })));
  assert.notEqual(textByTestId(failed.host, "legacy-apply-error"), "");
});

void test("an old name is added with both of its texts", async (context) => {
  const { host, t, sent, save } = await open(context, "/categories/legacy", { page: { ...PAGE, rows: [], tags: [] } });
  await click(byRole(host, "button", t("tax.legacy_new")));
  await write(byRole(host, "textbox", t("tax.legacy_category")), "Casa");
  await save();
  assert.equal(sent.length, 0);
  await write(byRole(host, "textbox", t("tax.legacy_label")), "Renda");
  await save();
  assert.deepEqual(sent[0]?.args, [{ legacyCategory: "Casa", legacyLabel: "Renda" }]);
});

void test("each part says when it does not load", async (context) => {
  const gone = () => Promise.resolve(refused(500, "internal_error"));
  for (const [path, prefix] of [["/categories", "tax"], ["/categories/tags", "tags"], ["/categories/legacy", "legacy"]] as const) {
    const { host } = await open(context, path, { load: { tree: gone, tags: gone, legacy: gone } });
    assert.notEqual(textByTestId(host, `${prefix}-error`), "");
  }
});
