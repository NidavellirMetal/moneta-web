import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import { refused } from "../../api/outcome.ts";
import type { ReportActions } from "../../api/reports.ts";
import type { CategoryAmount } from "../../domain/household.ts";
import type { TxnCatalog } from "../../domain/txnRead.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, resize, write } from "../../test/roles.ts";
import { ReportsScreen } from "./ReportsScreen.tsx";

const NONE = { pendingCount: 0, pendingMinor: 0 };
const HEALTH: CategoryAmount = { code: "saude", label: { pt: "Saúde", en: "Health" }, amountMinor: 1000 };
const CATALOG: TxnCatalog = {
  accounts: [],
  scopes: [],
  categories: [
    { id: "c1", code: "saude", label: { pt: "Saúde", en: "Health" } },
    { id: "c2", code: "casa", label: { pt: "Casa", en: "" } },
  ],
  tags: [{ id: "g1", name: "viagemteste" }],
  members: [{ id: "m1", name: "Membro Fixtureb" }],
};
/** March and April of three years, and May of this one, which is still to come. */
const POINTS = ["2097-03", "2098-03", "2098-04", "2099-03", "2099-04", "2099-05"].map((period, index) => ({ period, amountMinor: index * 1000 }));

async function open(context: TestContext, path: string, load: Partial<ReportActions> = {}) {
  context.after(() => resize(1024));
  const visited: string[] = [];
  const missing = () => Promise.resolve(refused(404, "not_found"));
  const actions: ReportActions = {
    annual: missing,
    trend: missing,
    tags: missing,
    people: missing,
    catalog: () => Promise.resolve(CATALOG),
    subcategories: (id) => Promise.resolve({ rows: id === "c1" ? [{ id: "s1", code: "farmacia", categoryId: "c1", label: { pt: "Farmácia", en: "Pharmacy" } }] : [] }),
    ...load,
  };
  const view = await renderWithLocale(createElement(ReportsScreen, {
    path,
    now: new Date(2099, 3, 2),
    actions,
    onNavigate: (to) => { visited.push(to); },
  }), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  await act(async () => { await Promise.resolve(); });
  const { t } = await createI18n("en");
  return { host: view.host, t, visited };
}

void test("each report has a tab and keeps the year, and the history has no year to choose", async (context) => {
  const { host, t, visited } = await open(context, "/reports/tags?year=2098", { tags: () => Promise.resolve({ ...NONE, tags: [] }) });
  assert.equal(byRole(host, "link", t("reports.tags")).getAttribute("aria-current"), "page");
  await click(byRole(host, "link", t("reports.people")));
  await click(byRole(host, "link", t("kit.period.next_year")));
  assert.deepEqual(visited, ["/reports/people?year=2098", "/reports/tags?year=2099"]);
  assert.equal(textByTestId(host, "reports-empty"), t("reports.no_tags", { year: "2098" }));
  const annual = await open(context, "/reports/annual", { annual: () => Promise.resolve({ report: { ...NONE, years: [] }, categories: [] }) });
  assert.equal(allByRole(annual.host, "link", t("kit.period.previous_year")).length, 0);
  assert.equal(textByTestId(annual.host, "reports-empty"), t("reports.no_spending"));
});

void test("the history has a column for each category and opens the lines of a year", async (context) => {
  await resize(1024);
  const years = ["2098", "2099"].map((period) => ({ period, totalMinor: 1000, categories: [HEALTH] }));
  const { host, t, visited } = await open(context, "/reports/annual", { annual: () => Promise.resolve({ report: { pendingCount: 2, pendingMinor: -100, years }, categories: [] }) });
  const table = byRole(byRole(host, "region", t("reports.years")), "table");
  assert.deepEqual(allByRole(table, "columnheader").map((cell) => cell.textContent), [t("report.period"), t("reports.total"), "Health"]);
  assert.ok(allByRole(table, "row").at(-1)?.textContent.includes("€20.00"));
  await click(byRole(table, "link", "2099"));
  assert.deepEqual(visited, ["/transactions?from=2099-01-01&to=2099-12-31"]);
  assert.ok(textByTestId(host, "reports-annual-pending").includes("2"));
  assert.ok(host.querySelector("[data-testid='reports-annual-chart']") !== null);
});

void test("a trend is chosen by name, and a new kind of series forgets the old one", async (context) => {
  let asked = 0;
  const { host, t, visited } = await open(context, "/reports/trends?dimension=category", { trend: () => { asked += 1; return Promise.resolve(refused(404, "not_found")); } });
  assert.equal(asked, 0);
  assert.equal(textByTestId(host, "reports-choose"), t("reports.choose_first"));
  const names = [...byRole(host, "combobox", t("reports.dim_category")).querySelectorAll("option")].map((option) => option.textContent);
  assert.deepEqual(names, [t("reports.choose"), "Health", "Casa"]);
  await write(byRole(host, "combobox", t("reports.dim_category")), "saude");
  await write(byRole(host, "combobox", t("reports.dimension")), "tag");
  await click(byRole(host, "button", t("reports.three_years")));
  assert.deepEqual(visited, [
    "/reports/trends?year=2099&dimension=category&key=saude",
    "/reports/trends?year=2099&dimension=tag",
    "/reports/trends?year=2099&dimension=category&years=3",
  ]);
});

void test("each kind of series has its own names", async (context) => {
  const optionsOf = async (dimension: "tag" | "beneficiary" | "subcategory") => {
    const { host, t } = await open(context, `/reports/trends?dimension=${dimension}`);
    return [...byRole(host, "combobox", t(`reports.dim_${dimension}`)).querySelectorAll("option")].slice(1).map((option) => [option.value, option.textContent]);
  };
  assert.deepEqual(await optionsOf("tag"), [["viagemteste", "viagemteste"]]);
  assert.deepEqual(await optionsOf("beneficiary"), [["m1", "Membro Fixtureb"]]);
  assert.deepEqual(await optionsOf("subcategory"), [["farmacia", "Pharmacy"]]);
  const sub = await open(context, "/reports/trends?dimension=subcategory");
  assert.deepEqual([...sub.host.querySelectorAll("optgroup")].map((group) => group.label), ["Health"]);
  const merchant = await open(context, "/reports/trends?dimension=merchant");
  assert.equal(textByTestId(merchant.host, "reports-choose"), merchant.t("reports.write_first"));
  assert.equal(allByRole(merchant.host, "textbox", merchant.t("reports.dim_merchant")).length, 1);
});

void test("three years are three lines, with the total of each, up to this month", async (context) => {
  await resize(1024);
  const { host, t } = await open(context, "/reports/trends?dimension=category&key=saude&years=3", { trend: () => Promise.resolve({ ...NONE, points: POINTS }) });
  assert.ok(byRole(host, "figure", t("reports.by_month", { name: "Health" })) instanceof window.HTMLElement);
  const totals = textByTestId(host, "reports-trend-totals");
  assert.ok(totals.includes(t("reports.total_of", { year: "2099" })) && totals.includes("€70.00") && totals.includes("€30.00"));
  assert.equal(totals.includes("2097"), false);
  await click(byRole(host, "button", t("kit.chart.table")));
  const table = byRole(host, "table");
  assert.deepEqual(allByRole(table, "columnheader").map((cell) => cell.textContent), [t("kit.chart.period"), "2099", "2098"]);
  assert.ok(allByRole(table, "row")[4]?.textContent.startsWith("April"));
});

void test("one year names its months in full, and a series without an amount says so", async (context) => {
  const one = await open(context, "/reports/trends?dimension=category&key=saude", { trend: () => Promise.resolve({ ...NONE, points: POINTS.slice(3) }) });
  await click(byRole(one.host, "button", one.t("kit.chart.table")));
  assert.ok(allByRole(byRole(one.host, "table"), "row")[1]?.textContent.startsWith("January 2099"));
  const none = await open(context, "/reports/trends?dimension=category&key=gone", { trend: () => Promise.resolve({ ...NONE, points: [{ period: "2099-01", amountMinor: 0 }] }) });
  assert.equal(textByTestId(none.host, "reports-empty"), none.t("reports.no_series", { name: "gone" }));
  assert.ok(byRole(none.host, "combobox", none.t("reports.dim_category")).textContent.includes("gone"));
});

const TAGS = { ...NONE, tags: [
  { id: "g1", name: "viagemteste", totalMinor: 9000, first: "2099-04-01", last: "2099-04-02" },
  { id: "", name: "festateste", totalMinor: 100, first: "2099-02-01", last: "2099-02-01" },
] };

void test("a tag opens its lines, or its months when the list cannot filter by it", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context, "/reports/tags", { tags: () => Promise.resolve(TAGS) });
  const table = byRole(byRole(host, "region", t("reports.by_tag")), "table");
  assert.deepEqual(allByRole(table, "columnheader").map((cell) => cell.textContent), [t("reports.dim_tag"), t("reports.days"), t("reports.total")]);
  await click(byRole(table, "link", "viagemteste"));
  await click(byRole(table, "link", "festateste"));
  assert.deepEqual(visited, ["/transactions?from=2099-01-01&to=2099-12-31&tag=g1", "/reports/trends?year=2099&dimension=tag&key=festateste"]);
  await resize(360);
  assert.equal(allByRole(host, "table").length, 0);
  assert.equal(allByRole(byRole(host, "list", t("reports.by_tag")), "listitem").length, 2);
});

void test("a beneficiary opens the months of that person", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context, "/reports/people", { people: () => Promise.resolve({ ...NONE, people: [{ id: "m1", name: "Membro Fixtureb", totalMinor: 500 }] }) });
  await click(byRole(byRole(host, "region", t("reports.by_person")), "link", "Membro Fixtureb"));
  assert.deepEqual(visited, ["/reports/trends?year=2099&dimension=beneficiary&key=m1"]);
  const none = await open(context, "/reports/people", { people: () => Promise.resolve({ ...NONE, people: [] }) });
  assert.equal(textByTestId(none.host, "reports-empty"), t("reports.no_people", { year: "2099" }));
});

void test("a failed report can be tried again", async (context) => {
  for (const [path, prefix] of [["annual", "annual"], ["trends?key=saude", "trend"], ["tags", "tags"], ["people", "people"]] as const) {
    const { host, t } = await open(context, `/reports/${path}`);
    assert.ok(textByTestId(host, `reports-${prefix}-error`).includes(t("reports.what")), path);
  }
  const names = await open(context, "/reports/trends", { catalog: () => Promise.resolve(refused(503, "database_unavailable")) });
  assert.ok(textByTestId(names.host, "reports-series-error").includes(names.t("reports.series")));
});
