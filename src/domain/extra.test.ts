import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cashbackHref,
  cashbackQuery,
  cashEntry,
  cashHref,
  cashSpend,
  isoDate,
  programShown,
  readCash,
  readCashback,
  readCashCatalog,
  readPrograms,
} from "./extra.ts";

const pending = { count: 1, total_minor: -50 };
const span = { from: "2099-01-01", to: "2099-12-31", group: "month" as const };

void test("cashback queries fall back when the address is incomplete", () => {
  const now = new Date(2099, 3, 2);
  const cashback = cashbackQuery("/cashback", now);
  assert.deepEqual(cashback, { year: 2099, program: "" });
  assert.deepEqual(cashbackQuery("/cashback?year=1990&program=Outro", now), { year: 2000, program: "Outro" });
  assert.equal(cashbackQuery("/cashback?year=2200", now).year, 2100);
  assert.equal(cashbackQuery("/cashback?year=nope", new Date(1990, 0, 1)).year, 2000);
});

void test("the addresses of cashback and cash keep what is chosen", () => {
  assert.equal(cashbackHref("2099", "a b"), "/cashback?year=2099&program=a+b");
  assert.equal(cashHref(span), "/cash?from=2099-01-01&to=2099-12-31");
});

void test("a cash line is a spend on a cash account", () => {
  assert.equal(cashSpend(0), null);
  assert.equal(cashSpend(1.5), null);
  assert.equal(cashSpend(500), -500);
  assert.equal(cashSpend(-500), -500);
  const body = cashEntry({
    accountId: "cash-1",
    currency: "EUR",
    date: "2099-04-02",
    description: " COMPRA LOJA CASA ",
    amountMinor: 500,
    scopeCode: "conjunta",
    categoryCode: "varias",
  });
  assert.ok(body !== null);
  assert.equal(body.amount_minor, -500);
  assert.equal(body.description, "COMPRA LOJA CASA");
  assert.equal(body.txn_type, "purchase");
  const part = body.allocations[0];
  assert.ok(part !== undefined);
  assert.equal(part.source, "manual");
  assert.equal(cashEntry({
    accountId: "",
    currency: "EUR",
    date: "2099-04-02",
    description: "TAXA TESTE",
    amountMinor: 100,
    scopeCode: "conjunta",
    categoryCode: "varias",
  }), null);
  assert.equal(isoDate(new Date(2099, 3, 2)), "2099-04-02");
});

void test("the programmes in use come first, and an unknown one opens the first", () => {
  const programs = readPrograms({ items: [
    { code: "old", name: "Antigo", active: false },
    { code: "b", name: "Beta", active: true },
    { code: "a", name: "Alfa", active: true },
    { code: 1 },
  ] });
  assert.ok(programs !== null);
  assert.deepEqual(programs.map((item) => item.code), ["a", "b", "old"]);
  assert.equal(programShown(programs, "old")?.active, false);
  assert.equal(programShown(programs, "nope")?.code, "a");
  assert.equal(programShown([], ""), null);
  assert.equal(readPrograms({}), null);
});

void test("cashback and cash documents keep the figures the engine returns", () => {
  const cashback = readCashback({
    program: "cetelem",
    year: 2099,
    pending,
    cumulative_minor: 10,
    statements: [{
      id: "cb-1",
      period: "2099-04",
      eligible_minor: 1000,
      reported_minor: 10,
      estimated_minor: 10,
      difference_minor: 0,
    }, {}],
    months: [{ period: "2099-04", reported_minor: 10, estimated_minor: 10 }, { period: 1 }],
  });
  assert.ok(cashback !== null);
  assert.equal(cashback.cumulativeMinor, 10);
  assert.equal(cashback.statements.length, 1);
  assert.equal(readCashback({ program: "cetelem", year: 2099, pending }), null);
  assert.equal(readCashback(null), null);
  assert.equal(readCashback({ pending, year: 2099, cumulative_minor: 0, statements: [], months: [] }), null);
  const dropped = readCashback({
    program: "cetelem",
    pending,
    year: 2099,
    cumulative_minor: 0,
    statements: [null],
    months: [null],
  });
  assert.ok(dropped !== null);
  assert.equal(dropped.statements.length, 0);
  assert.equal(dropped.months.length, 0);
  const cash = readCash({
    pending,
    months: [{ period: "2099-04", withdrawals_minor: 500, recorded_minor: 400, unexplained_minor: 100 }, null, { period: "2099-05", withdrawals_minor: 1.5, recorded_minor: 0, unexplained_minor: 0 }],
    lines: [{ value_date: "2099-04-02", merchant_key: "LOJA CASA", amount_minor: -400 }, { amount_minor: "no" }],
  });
  assert.ok(cash !== null);
  const line = cash.lines[0];
  assert.ok(line !== undefined);
  assert.equal(line.merchantKey, "LOJA CASA");
  assert.equal(readCash({ pending, months: [] }), null);
});

void test("the cash catalog keeps cash accounts and coded choices", () => {
  const catalog = readCashCatalog(
    { items: [{ id: "cash-1", name: "Caixa teste", kind: "cash", currency: "EUR" }, { id: "card-1", name: "Cartão", kind: "card", currency: "EUR" }, { id: "cash-2", name: "Sem moeda", kind: "cash", currency: "" }] },
    { items: [{ code: "conjunta", label: { "pt-PT": "Conjunta", en: "Joint" } }, { code: "" }] },
    { items: [{ code: "varias", label: null }] },
  );
  assert.ok(catalog !== null);
  assert.equal(catalog.accounts.length, 1);
  const scope = catalog.scopes[0];
  const category = catalog.categories[0];
  assert.ok(scope !== undefined && category !== undefined);
  assert.equal(scope.label.en, "Joint");
  assert.equal(category.label.pt, "");
  assert.equal(readCashCatalog({ items: [] }, {}, { items: [] }), null);
  assert.equal(readCashCatalog(null, { items: [] }, { items: [] }), null);
});
