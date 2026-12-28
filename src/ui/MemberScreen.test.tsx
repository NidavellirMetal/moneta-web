import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { HouseholdActions, MemberPage } from "../api/household.ts";
import { refused } from "../api/outcome.ts";
import type { MemberPeriod } from "../domain/household.ts";
import { createI18n } from "../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, resize } from "../test/roles.ts";
import { MemberScreen } from "./MemberScreen.tsx";

const APRIL: MemberPeriod = {
  period: "2099-04",
  receivedMinor: 5000,
  investedMinor: 200,
  categories: [{ code: "saude", label: { pt: "Saúde", en: "Health" }, amountMinor: 1000 }],
  ownMinor: 1000,
  shareMinor: 500,
  expensesMinor: -1500,
  differenceMinor: 3500,
  fixedRateBp: null,
  discretionaryRateBp: null,
  investmentRateBp: null,
};
const page: MemberPage = {
  report: { pendingCount: 1, pendingMinor: -100, periods: [{ ...APRIL, period: "2099-03" }, APRIL] },
  scopeId: "s1",
  categories: [],
};
const ADULTS = { adults: [{ id: "a1", displayName: "Membro Fixturea" }, { id: "a2", displayName: "Membro Fixtureb" }] };

async function open(context: TestContext, path: string, load: Partial<HouseholdActions> = {}) {
  context.after(() => resize(1024));
  const visited: string[] = [];
  const replaced: string[] = [];
  const actions: HouseholdActions = {
    loadJoint: () => Promise.resolve(refused(404, "not_found")),
    loadAdults: () => Promise.resolve(ADULTS),
    loadMember: () => Promise.resolve(page),
    addAdjustment: () => Promise.resolve(null),
    removeAdjustment: () => Promise.resolve(null),
    ...load,
  };
  const view = await renderWithLocale(createElement(MemberScreen, {
    path,
    now: new Date(2099, 3, 2),
    actions,
    onNavigate: (to) => { visited.push(to); },
    onReplace: (to) => { replaced.push(to); },
  }), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  const { t } = await createI18n("en");
  return { host: view.host, t, visited, replaced };
}

void test("the bare list opens the first adult, and each adult has a tab", async (context) => {
  const bare = await open(context, "/members");
  assert.deepEqual(bare.replaced, ["/members/a1?from=2099-01-01&to=2099-12-31&group=month"]);
  const one = await open(context, "/members/a1?from=2095-01-01&to=2099-12-31&group=year");
  assert.equal(byRole(one.host, "link", "Membro Fixturea").getAttribute("aria-current"), "page");
  await click(byRole(one.host, "link", "Membro Fixtureb"));
  assert.deepEqual(one.visited, ["/members/a2?from=2095-01-01&to=2099-12-31&group=year"]);
  assert.deepEqual(one.replaced, []);
  const none = await open(context, "/members", { loadAdults: () => Promise.resolve({ adults: [] }) });
  assert.equal(textByTestId(none.host, "members-empty"), none.t("member.none"));
});

void test("the report has what came in, what went out by category, and what is left", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context, "/members/a1");
  const table = byRole(byRole(host, "region", t("member.periods")), "table");
  assert.deepEqual(allByRole(table, "columnheader").map((cell) => cell.textContent), [
    t("report.period"), t("report.received"), "Health", t("report.own"), t("report.share"), t("member.spent"), t("member.left"), t("member.invested"),
  ]);
  const total = allByRole(table, "row").at(-1)?.textContent ?? "";
  assert.ok(total.includes("€100.00") && total.includes("-€30.00") && total.includes("+€70.00"));
  await click(byRole(table, "link", "April 2099"));
  await click(byRole(host, "button", t("report.semester")));
  await click(byRole(host, "link", t("dash.review", { count: 1 })));
  assert.deepEqual(visited, [
    "/transactions?from=2099-04-01&to=2099-04-30&scope=s1",
    "/members/a1?from=2099-01-01&to=2099-12-31&group=semester",
    "/review",
  ]);
});

void test("a year of an adult has three rates", async (context) => {
  await resize(1024);
  const year = { ...APRIL, period: "2099", fixedRateBp: 3000, discretionaryRateBp: 1500, investmentRateBp: 400 };
  const { host } = await open(context, "/members/a1?from=2095-01-01&to=2099-12-31&group=year", {
    loadMember: () => Promise.resolve({ ...page, report: { ...page.report, periods: [year] } }),
  });
  const shown = textByTestId(host, "member-periods");
  assert.ok(shown.includes("30.00%") && shown.includes("15.00%") && shown.includes("4.00%"));
});

void test("an empty report says so, and each failed load can be tried again", async (context) => {
  const blank = await open(context, "/members/a1", { loadMember: () => Promise.resolve({ ...page, report: { ...page.report, periods: [] } }) });
  assert.equal(textByTestId(blank.host, "member-empty"), blank.t("report.none"));
  let calls = 0;
  const report = await open(context, "/members/a1", {
    loadMember: () => {
      calls += 1;
      return Promise.resolve(calls === 1 ? refused(404, "not_found") : page);
    },
  });
  assert.ok(textByTestId(report.host, "member-error").includes(report.t("errors:not_found")));
  await click(byRole(report.host, "button", report.t("remote.retry")));
  assert.notEqual(textByTestId(report.host, "member-periods"), "");
  const list = await open(context, "/members", { loadAdults: () => Promise.resolve(refused(503, "database_unavailable")) });
  assert.ok(textByTestId(list.host, "members-error").includes(list.t("errors:database_unavailable")));
});
