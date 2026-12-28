import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { HouseholdActions, JointPage } from "../api/household.ts";
import { refused } from "../api/outcome.ts";
import type { AdjustmentBody, JointPeriod } from "../domain/household.ts";
import type { Locale } from "../domain/format.ts";
import { createI18n } from "../i18n/index.ts";
import { renderWithLocale, routed, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, resize, write } from "../test/roles.ts";
import { JointScreen } from "./JointScreen.tsx";
import { ToastProvider } from "./kit/Toast.tsx";

function period(name: string, totalMinor: number): JointPeriod {
  return {
    period: name,
    totalMinor,
    categories: [
      { code: "casa", label: { pt: "Casa", en: "Home" }, amountMinor: totalMinor },
      { code: "varias", label: { pt: "Várias", en: "Other" }, amountMinor: 0 },
    ],
    partner: { receivedMinor: 90000, transferredMinor: 10000, expensesMinor: -21000, contributionMinor: 79000, shareMinor: 75500, differenceMinor: 3500 },
    fixedRateBp: null,
    discretionaryRateBp: null,
  };
}

const page: JointPage = {
  report: {
    pendingCount: 2,
    pendingMinor: -300,
    periods: [period("2099-03", 2000), period("2099-04", 151000)],
    settlement: { payer: { id: "a1", name: "Ana" }, partner: { id: "a2", name: "Rui" }, transferMinor: 14530 },
  },
  adjustments: [{ id: "x1", date: "2099-03-05", label: "Frigorífico", amountMinor: 20000, payerId: "a1", payeeId: "a2" }],
  scopeId: "s0",
  categories: [],
};

interface Options {
  readonly path?: string;
  readonly locale?: Locale;
  readonly shown?: JointPage;
  readonly actions?: Partial<HouseholdActions>;
}

async function open(context: TestContext, { path = "/joint", locale = "en", shown = page, actions = {} }: Options = {}) {
  context.after(() => resize(1024));
  const visited: string[] = [];
  const all: HouseholdActions = {
    loadJoint: () => Promise.resolve(shown),
    loadAdults: () => Promise.resolve({ adults: [] }),
    loadMember: () => Promise.resolve(refused(404, "not_found")),
    addAdjustment: () => Promise.resolve(null),
    removeAdjustment: () => Promise.resolve(null),
    ...actions,
  };
  const { ui, go } = routed(path, (at) => createElement(JointScreen, { path: at, now: new Date(2099, 3, 2), actions: all, onNavigate: (to) => { visited.push(to); } }));
  const view = await renderWithLocale(createElement(ToastProvider, null, ui), locale);
  context.after(() => { act(() => { view.unmount(); }); });
  const { t } = await createI18n(locale);
  return { host: view.host, t, visited, go };
}

const withTransfer = (transferMinor: number): JointPage => ({
  ...page,
  report: { ...page.report, settlement: { payer: { id: "a1", name: "Ana" }, partner: { id: "a2", name: "Rui" }, transferMinor } },
});

void test("the page says who transfers to whom, and how the figure is made up", async (context) => {
  const owes = await open(context, { locale: "pt-PT" });
  assert.match(textByTestId(owes.host, "joint-transfer"), /^Rui deve transferir 145,30\s€ a Ana$/u);
  const terms = textByTestId(owes.host, "joint-terms");
  assert.match(terms, /até hoje.*345,30\s€.*-200,00\s€.*Ana/u);
  assert.ok(textByTestId(owes.host, "joint-settlement").includes(owes.t("dash.provisional")));
  const reverse = await open(context, { shown: withTransfer(-100) });
  assert.equal(textByTestId(reverse.host, "joint-transfer"), "Ana should transfer €1.00 to Rui");
  const even = await open(context, { shown: { ...withTransfer(0), adjustments: [] }, path: "/joint?from=2098-01-01&to=2098-12-31&group=month" });
  assert.equal(textByTestId(even.host, "joint-transfer"), even.t("joint.even"));
  assert.equal(textByTestId(even.host, "joint-terms"), even.t("joint.until", { day: "December 31, 2098" }));
  const alone = await open(context, { shown: { ...page, report: { ...page.report, settlement: null, periods: page.report.periods.map((row) => ({ ...row, partner: null })) } } });
  assert.ok(textByTestId(alone.host, "joint-settlement").includes(alone.t("dash.transfer_missing")));
  assert.equal(allByRole(alone.host, "columnheader", alone.t("joint.contribution")).length, 0);
});

void test("the table has the newest period first, its totals, and no empty category", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context);
  const table = byRole(byRole(host, "region", t("joint.periods")), "table");
  const rows = allByRole(table, "row").map((row) => row.textContent);
  assert.ok(rows[1]?.startsWith("April 2099") && rows[1].includes("€1,510.00") && rows[1].includes("+€35.00"));
  assert.ok(rows[3]?.startsWith(t("report.total")) && rows[3].includes("€1,530.00") && rows[3].includes("+€70.00"));
  assert.equal(allByRole(table, "columnheader", "Home").length, 1);
  assert.equal(allByRole(table, "columnheader", "Other").length, 0);
  assert.equal(allByRole(host, "figure").length, 1);
  await click(byRole(table, "link", "April 2099"));
  await click(byRole(host, "button", t("report.semester")));
  await click(byRole(host, "button", t("report.year")));
  await click(byRole(host, "link", t("kit.period.previous_year")));
  assert.deepEqual(visited, [
    "/transactions?from=2099-04-01&to=2099-04-30&scope=s0",
    "/joint?from=2099-01-01&to=2099-12-31&group=semester",
    "/joint?from=2095-01-01&to=2099-12-31&group=year",
    "/joint?from=2098-01-01&to=2098-12-31&group=month",
  ]);
});

void test("a phone shows the total and the difference, and opens the rest", async (context) => {
  await resize(360);
  const { host, t } = await open(context, { shown: { ...page, report: { ...page.report, periods: [period("2099-H1", 2000)] } } });
  assert.equal(allByRole(host, "table").length, 0);
  const summary = byRole(host, "region", t("joint.periods")).querySelector("summary");
  assert.equal(summary?.textContent, `${t("report.half_of", { half: 1, year: "2099" })}${t("report.total")} €20.00${t("report.difference")} +€35.00`);
  assert.ok(textByTestId(host, "joint-periods").includes(t("joint.contribution")));
  assert.equal(allByRole(host, "figure").length, 0);
});

void test("a year has rates, or says what they need", async (context) => {
  const rated = { ...period("2099", 151000), fixedRateBp: 3250, discretionaryRateBp: 1000 };
  const path = "/joint?from=2095-01-01&to=2099-12-31&group=year";
  const known = await open(context, { path, shown: { ...page, report: { ...page.report, periods: [rated] } } });
  assert.ok(textByTestId(known.host, "joint-periods").includes("32.50%"));
  assert.equal(allByRole(known.host, "link", known.t("joint.incomes")).length, 0);
  const none = await open(context, { path, shown: { ...page, report: { ...page.report, periods: [period("2098", 1), period("2099", 1)] } } });
  await click(byRole(none.host, "link", none.t("joint.incomes")));
  assert.deepEqual(none.visited, ["/settings/inputs"]);
});

void test("the figures of a period keep their day and their columns while another period loads", async (context) => {
  await resize(1024);
  const { host, t, go } = await open(context, {
    path: "/joint?from=2098-01-01&to=2098-12-31&group=month",
    actions: { loadJoint: ({ group }) => group === "month" ? Promise.resolve(page) : new Promise(() => undefined) },
  });
  await go("/joint?from=2095-01-01&to=2099-12-31&group=year");
  assert.ok(textByTestId(host, "joint-terms").includes(t("joint.until", { day: "December 31, 2098" })));
  assert.equal(allByRole(host, "columnheader", t("report.fixed")).length, 0);
});

void test("an adjustment asks who owes, never who paid, and reads the page again", async (context) => {
  const sent: AdjustmentBody[] = [];
  let loads = 0;
  const { host, t } = await open(context, {
    actions: {
      loadJoint: () => {
        loads += 1;
        return Promise.resolve(page);
      },
      addAdjustment: (body) => {
        sent.push(body);
        return Promise.resolve(sent.length === 1 ? refused(422, "invalid_body") : null);
      },
    },
  });
  await click(byRole(host, "button", t("joint.add")));
  const dialog = byRole(document, "dialog", t("joint.add"));
  const save = () => click(byRole(dialog, "button", t("joint.add_save")));
  await save();
  const who = byRole(dialog, "combobox", t("joint.who"));
  assert.equal(descriptionOf(who), t("login.required"));
  assert.ok(document.activeElement === who);
  assert.equal(sent.length, 0);
  await write(who, "partner");
  await write(byRole(dialog, "textbox", t("joint.amount")), "50.00");
  await write(byRole(dialog, "textbox", t("joint.why")), " Dinner ");
  await save();
  assert.ok(dialog.textContent.includes(t("errors:invalid_body")));
  await write(who, "payer");
  await write(byRole(dialog, "textbox", t("joint.amount")), "-50.00");
  await save();
  assert.deepEqual(sent.map((body) => [body.payer_member_id, body.payee_member_id, body.amount_minor]), [["a2", "a1", 5000], ["a1", "a2", 5000]]);
  assert.equal(sent[1]?.label, "Dinner");
  assert.equal(sent[1].entry_date, "2099-04-02");
  assert.equal(allByRole(document, "dialog").length, 0);
  assert.equal(loads, 2);
});

void test("an adjustment is removed only after a question", async (context) => {
  const removed: string[] = [];
  const { host, t } = await open(context, {
    shown: { ...page, adjustments: [...page.adjustments, { id: "x2", date: "2099-03-06", label: "Other", amountMinor: 1, payerId: "gone", payeeId: "a1" }] },
    actions: {
      removeAdjustment: (id) => {
        removed.push(id);
        return Promise.resolve(removed.length === 1 ? refused(503, "database_unavailable") : null);
      },
    },
  });
  const rows = textByTestId(host, "joint-adjustments");
  assert.ok(rows.includes(t("joint.debt", { from: "Ana", to: "Rui" })));
  assert.ok(rows.includes(t("joint.debt", { from: t("joint.someone"), to: "Ana" })));
  const name = t("joint.remove_name", { name: "Frigorífico" });
  await click(byRole(host, "button", name));
  const dialog = byRole(document, "dialog", name);
  assert.ok(dialog.textContent.includes("€200.00"));
  await click(byRole(dialog, "button", t("joint.remove")));
  assert.ok(dialog.textContent.includes(t("errors:database_unavailable")));
  await click(byRole(dialog, "button", t("joint.remove")));
  assert.deepEqual(removed, ["x1", "x1"]);
  assert.equal(allByRole(document, "dialog").length, 0);
});

void test("an empty period says so, and a failed load can be tried again", async (context) => {
  const empty = await open(context, { shown: { ...page, report: { ...page.report, periods: [] } } });
  assert.equal(textByTestId(empty.host, "joint-empty"), empty.t("report.none"));
  let calls = 0;
  const failing = await open(context, {
    actions: {
      loadJoint: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? refused(401, "unauthenticated") : page);
      },
    },
  });
  await click(byRole(failing.host, "button", failing.t("remote.retry")));
  assert.equal(textByTestId(failing.host, "joint-transfer"), "Rui should transfer €145.30 to Ana");
});
