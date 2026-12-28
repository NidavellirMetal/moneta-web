import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { ExtraActions } from "../api/extra.ts";
import { refused } from "../api/outcome.ts";
import type { CashbackPage, CashbackReport } from "../domain/extra.ts";
import { createI18n } from "../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, resize, write } from "../test/roles.ts";
import { CashbackScreen } from "./CashbackScreen.tsx";

const report: CashbackReport = {
  program: "teste",
  year: 2099,
  pendingCount: 2,
  pendingMinor: -300,
  cumulativeMinor: 28,
  statements: [
    { id: "cb-1", period: "2099-01", eligibleMinor: 1000, reportedMinor: 10, estimatedMinor: 10, differenceMinor: 0 },
    { id: "cb-2", period: "2099-02", eligibleMinor: 1000, reportedMinor: 6, estimatedMinor: 10, differenceMinor: -4 },
    { id: "cb-3", period: "2099-03", eligibleMinor: 1000, reportedMinor: 12, estimatedMinor: 10, differenceMinor: 2 },
  ],
  months: [
    { period: "2099-01", reportedMinor: 10, estimatedMinor: 10 },
    { period: "2099-02", reportedMinor: 6, estimatedMinor: 10 },
    { period: "2099-03", reportedMinor: 12, estimatedMinor: 10 },
  ],
};
const TESTE = { code: "teste", name: "Cartão teste", active: true };
const OLD = { code: "outro", name: "Outro", active: false };

async function open(context: TestContext, load: ExtraActions["loadCashback"], path = "/cashback") {
  const visited: string[] = [];
  const actions: ExtraActions = {
    loadReport: () => Promise.resolve(refused(409, "not_found")),
    loadCashback: load,
    loadCashPage: () => Promise.resolve(refused(409, "not_found")),
    saveCash: () => Promise.resolve(null),
  };
  const view = await renderWithLocale(createElement(CashbackScreen, {
    path,
    now: new Date(2099, 3, 2),
    actions,
    onNavigate: (to) => { visited.push(to); },
  }), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  const { t } = await createI18n("en");
  return { host: view.host, t, visited };
}

const shows = (page: CashbackPage) => () => Promise.resolve(page);

void test("the newest statement comes first and says how it differs from the rate", async (context) => {
  context.after(() => resize(1024));
  await resize(1024);
  const { host, t, visited } = await open(context, shows({ programs: [TESTE], report }));
  assert.ok(textByTestId(host, "cashback-cumulative").includes("€0.28"));
  const rows = allByRole(byRole(byRole(host, "region", t("cashback.statements")), "table"), "row").map((row) => row.textContent);
  assert.ok(rows[1]?.includes("March 2099") && rows[1].includes(t("cashback.more", { amount: "€0.02" })));
  assert.ok(rows[2]?.includes(t("cashback.less", { amount: "€0.04" })));
  assert.ok(rows[3]?.includes(t("cashback.even")));
  assert.equal(allByRole(host, "figure").length, 1);
  assert.equal(allByRole(host, "combobox", t("cashback.program")).length, 0);
  await click(byRole(host, "link", t("dash.review", { count: 2 })));
  await click(byRole(host, "link", t("kit.period.previous_year")));
  assert.deepEqual(visited, ["/review", "/cashback?year=2098&program="]);
  await resize(360);
  assert.equal(allByRole(byRole(host, "list", t("cashback.statements")), "listitem").length, 3);
});

void test("another programme is a choice, and one that is no longer used says so", async (context) => {
  const asked: string[] = [];
  const { host, t, visited } = await open(context, (year, program) => {
    asked.push(`${String(year)} ${program}`);
    return Promise.resolve({ programs: [TESTE, OLD], report });
  }, "/cashback?year=2098");
  const programs = byRole(host, "combobox", t("cashback.program"));
  assert.equal(Reflect.get(programs, "value"), "teste");
  assert.deepEqual([...programs.querySelectorAll("option")].map((item) => item.textContent), ["Cartão teste", t("cashback.old", { name: "Outro" })]);
  await write(programs, "outro");
  assert.deepEqual(asked, ["2098 "]);
  assert.deepEqual(visited, ["/cashback?year=2098&program=outro"]);
});

void test("a household without a programme or without statements reads why", async (context) => {
  const none = await open(context, shows({ programs: [], report: null }));
  assert.equal(textByTestId(none.host, "cashback-none"), none.t("cashback.no_program"));
  const empty = await open(context, shows({ programs: [TESTE], report: { ...report, statements: [], months: [] } }));
  assert.equal(textByTestId(empty.host, "cashback-empty"), empty.t("cashback.no_statement", { year: 2099 }));
  const [first] = report.statements;
  assert.ok(first !== undefined);
  const one = await open(context, shows({ programs: [TESTE], report: { ...report, statements: [first], months: report.months.slice(0, 1) } }));
  assert.equal(allByRole(one.host, "figure").length, 0);
});

void test("a failed load can be tried again", async (context) => {
  let calls = 0;
  const { host, t } = await open(context, () => {
    calls += 1;
    return Promise.resolve(calls === 1 ? refused(401, "unauthenticated") : { programs: [TESTE], report });
  });
  assert.ok(textByTestId(host, "cashback-error").includes(t("errors:unauthenticated")));
  await click(byRole(host, "button", t("remote.retry")));
  assert.ok(textByTestId(host, "cashback-cumulative").includes("€0.28"));
});
