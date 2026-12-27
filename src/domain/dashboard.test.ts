import assert from "node:assert/strict";
import { test } from "node:test";

import { dashboardMonth, dashboardMonthFrom, dashboardState, rankedCategories, readDashboard, shiftMonth } from "./dashboard.ts";

const document = {
  month: "2099-04",
  income_minor: 5000,
  expenses_minor: -2000,
  savings_minor: 3000,
  savings_rate_bp: 6000,
  invested_minor: 400,
  cashback_minor: 10,
  pending: { count: 2, total_minor: -300 },
  categories: [{
    code: "varias",
    label: { "pt-PT": "Várias", en: "Other" },
    amount_minor: 2000,
    average_minor: 100,
  }, { name: "skip" }],
  months: [{
    period: "2099-04",
    income_minor: 5000,
    categories: [{ code: "varias", amount_minor: 2000 }, { amount_minor: 1 }],
  }],
  transfer_minor: 0,
  unexplained_cash_minor: 50,
  imports: [{ id: "batch-1", status: "open", created_at: "2099-04-02T00:00:00" }, { status: "open" }],
  merchants: [{ merchant_key: "LOJA CASA", amount_minor: 2000 }],
};

void test("a dashboard month is read and a bad body is refused", () => {
  assert.equal(dashboardMonthFrom("/dashboard?month=2099-04", new Date(2026, 0, 2)), "2099-04");
  assert.equal(dashboardMonthFrom("/dashboard?month=2099-13", new Date(2026, 11, 10)), "2026-12");
  assert.equal(dashboardMonth(new Date(2026, 0, 2)), "2026-01");
  assert.equal(shiftMonth("2099-01", -1), "2098-12");
  assert.equal(shiftMonth("0001-01", -1), "0001-01");
  assert.equal(shiftMonth("nope", 1), "nope");
  const loaded = readDashboard(document);
  assert.ok(loaded !== null);
  assert.equal(loaded.incomeMinor, 5000);
  assert.equal(loaded.pendingCount, 2);
  assert.equal(loaded.categories[0]?.label.pt, "Várias");
  assert.equal(loaded.transferMinor, 0);
  assert.equal(loaded.imports.length, 1);
  assert.equal(loaded.merchants[0]?.merchantKey, "LOJA CASA");
  assert.equal(readDashboard({ month: "2099-04", transfer_minor: null })?.transferMinor, null);
  assert.equal(readDashboard({}), null);
  assert.equal(readDashboard(null), null);
  const thin = readDashboard({
    month: "2099-04",
    months: [{ period: "2099-04", categories: "no" }, { income_minor: 1 }],
  });
  const month = thin?.months[0];
  assert.equal(thin?.months.length, 1);
  assert.equal(month?.categories.length, 0);
});

void test("a month without money is quiet, and a ledger without anything is new", () => {
  const state = (body: Readonly<Record<string, unknown>>, latest = "2099-04") => {
    const board = readDashboard({ month: "2099-04", ...body });
    return board === null ? null : dashboardState(board, latest);
  };
  assert.equal(state(document), "full");
  assert.equal(state({ cashback_minor: 5 }), "full");
  assert.equal(state({ pending: { count: 1, total_minor: 0 } }), "full");
  assert.equal(state({ imports: document.imports }), "quiet");
  assert.equal(state({ months: [{ period: "2099-03", income_minor: 1, categories: [] }] }), "quiet");
  assert.equal(state({ months: document.months.map((row) => ({ ...row, income_minor: 0 })) }), "quiet");
  assert.equal(state({ months: [{ period: "2099-03", income_minor: 0, categories: [] }] }), "new");
  assert.equal(state({}, "2099-05"), "quiet");
});

void test("the largest category comes first, and none is left without spending", () => {
  const codes = (...rows: readonly (readonly [string, number, number])[]) => {
    const board = readDashboard({ month: "2099-04", categories: rows.map(([code, amount, average]) => ({ code, amount_minor: amount, average_minor: average })) });
    return board === null ? null : rankedCategories(board).map((row) => row.code);
  };
  assert.deepEqual(codes(["casa", 5, 1], ["saude", 0, 3], ["lazer", 9, 1], ["ofertas", 0, 4]), ["lazer", "casa", "ofertas", "saude"]);
  assert.deepEqual(codes(["casa", 0, 1]), []);
});
