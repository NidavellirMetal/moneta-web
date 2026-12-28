import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import { refused } from "../../api/outcome.ts";
import type { StatementActions } from "../../api/statements.ts";
import { readStatementDetail, readStatements, type CardStatement, type StatementDetail } from "../../domain/statements.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, routed, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, resize, write } from "../../test/roles.ts";
import { STATEMENT, STATEMENT_DETAIL } from "../../test/statements.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { StatementsScreen } from "./StatementsScreen.tsx";

function detail(change: Partial<StatementDetail> = {}): StatementDetail {
  const read = readStatementDetail(STATEMENT_DETAIL);
  assert.ok(read !== null);
  return { ...read, ...change };
}

function row(change: Partial<CardStatement> = {}): CardStatement {
  const [read] = readStatements({ items: [STATEMENT] }) ?? [];
  assert.ok(read !== undefined);
  return { ...read, ...change };
}

const CARDS = [{ id: "card-1", name: "Cartão Teste" }, { id: "card-2", name: "Cartão Modelo" }];

async function open(context: TestContext, path: string, load: Partial<StatementActions> = {}) {
  context.after(() => resize(1024));
  const visited: string[] = [];
  const actions: StatementActions = {
    list: () => Promise.resolve({ rows: [], cards: [] }),
    detail: () => Promise.resolve(detail()),
    pay: () => Promise.resolve(detail()),
    unpay: () => Promise.resolve(null),
    debits: () => Promise.resolve({ rows: [], next: null }),
    ...load,
  };
  const { ui, go } = routed(path, (at) => createElement(StatementsScreen, { path: at, now: new Date(2099, 3, 2), actions, onNavigate: (to: string) => { visited.push(to); } }));
  const view = await renderWithLocale(createElement(ToastProvider, null, ui), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  await act(async () => { await Promise.resolve(); });
  const { t } = await createI18n("en");
  return { host: view.host, t, visited, go };
}

void test("each statement says what is still open, and opens", async (context) => {
  await resize(1024);
  const rows = [
    row(),
    row({ id: "s2", status: "missing_debit", debitDifferenceMinor: null }),
    row({ id: "s3", status: "debit_mismatch", debitDifferenceMinor: -1245 }),
    row({ id: "s4", status: "lines_missing", linesDifferenceMinor: 700, pendingCount: 3 }),
    row({ id: "s5", status: "lines_missing", linesDifferenceMinor: 700, cashbackMinor: null }),
  ];
  const { host, t, visited } = await open(context, "/statements", { list: () => Promise.resolve({ rows, cards: CARDS.slice(0, 1) }) });
  const table = byRole(host, "table");
  const said = allByRole(table, "row").slice(1).map((line) => line.lastElementChild?.textContent);
  assert.deepEqual(said, [
    t("statements.reconciled"),
    t("statements.missing_debit"),
    t("statements.debit_mismatch", { amount: "€12.45" }),
    t("kit.count.pending", { count: 3 }),
    t("statements.lines_missing", { amount: "€7.00" }),
  ]);
  assert.equal(allByRole(host, "combobox", t("statements.card")).length, 0);
  const [first] = allByRole(table, "link");
  assert.ok(first !== undefined);
  await click(first);
  assert.deepEqual(visited, ["/statements/s1?year=2099"]);
});

void test("two cards are a choice, and each row names its own", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context, "/statements?year=2098", { list: () => Promise.resolve({ rows: [row()], cards: CARDS }) });
  assert.ok(allByRole(host, "columnheader").some((cell) => cell.textContent === t("statements.card")));
  await write(byRole(host, "combobox", t("statements.card")), "card-2");
  await click(byRole(host, "link", t("kit.period.previous_year")));
  assert.deepEqual(visited, ["/statements?year=2098&card=card-2", "/statements?year=2097"]);
  await resize(360);
  assert.equal(allByRole(host, "table").length, 0);
  assert.ok(byRole(host, "list", t("statements.of_year", { year: "2098" })).textContent.includes("Cartão Teste"));
});

void test("the statements of a year keep its name and its links while another year loads", async (context) => {
  await resize(1024);
  const { host, t, go } = await open(context, "/statements?year=2099", {
    list: ({ year }) => year === "2099" ? Promise.resolve({ rows: [row()], cards: CARDS }) : new Promise(() => undefined),
  });
  await go("/statements?year=2098");
  const table = byRole(byRole(host, "region", t("statements.of_year", { year: "2099" })), "table");
  assert.equal(byRole(table, "link").getAttribute("href"), "/statements/s1?year=2099");
});

void test("a year without statements leads to the import, and a failed list can be tried again", async (context) => {
  const none = await open(context, "/statements");
  assert.ok(textByTestId(none.host, "statements-empty").includes(none.t("statements.none", { year: "2099" })));
  await click(byRole(none.host, "link", none.t("statements.import")));
  assert.deepEqual(none.visited, ["/import"]);
  const failed = await open(context, "/statements", { list: () => Promise.resolve(refused(503, "database_unavailable")) });
  assert.ok(textByTestId(failed.host, "statements-error").includes(failed.t("statements.what")));
  const lost = await open(context, "/statements/s9", { detail: () => Promise.resolve(refused(404, "not_found")) });
  assert.ok(textByTestId(lost.host, "statement-error").includes(lost.t("statements.one")));
});

void test("one statement shows what it prints, its debit, and its lines", async (context) => {
  await resize(1024);
  const { host, t, visited } = await open(context, "/statements/s1?year=2099&card=card-1");
  assert.ok(textByTestId(host, "statement-facts").includes(t("statements.purchases")));
  assert.ok(byRole(host, "region", t("statements.debit")).textContent.includes("cartao teste"));
  await click(byRole(byRole(host, "region", t("statements.debit")), "link"));
  await click(byRole(byRole(host, "table"), "link"));
  await click(byRole(host, "link", t("statements.back")));
  assert.deepEqual(visited, ["/transactions/t9", "/transactions/t1", "/statements?year=2099&card=card-1"]);
  await resize(360);
  assert.equal(allByRole(host, "list", t("statements.registered")).length + allByRole(host, "group", t("statements.registered")).length > 0, true);
});

void test("lines that wait lead to their import, and lines that are missing have their amount", async (context) => {
  const waits = await open(context, "/statements/s1", { detail: () => Promise.resolve(detail({ status: "lines_missing", pendingCount: 2, pendingMinor: -700, linesDifferenceMinor: 700 })) });
  assert.ok(textByTestId(waits.host, "statement-pending").includes("€7.00"));
  await click(byRole(waits.host, "link", waits.t("dash.review", { count: 2 })));
  assert.deepEqual(waits.visited, ["/review?batch=b1"]);
  const gap = await open(context, "/statements/s1", { detail: () => Promise.resolve(detail({ status: "lines_missing", linesDifferenceMinor: 700, lines: [], due: "", debit: null })) });
  assert.ok(textByTestId(gap.host, "statement-facts").includes(gap.t("statements.gap", { amount: "€7.00" })));
  assert.ok(gap.host.textContent.includes(gap.t("statements.no_lines")));
  assert.ok(gap.host.textContent.includes(gap.t("statements.no_debit")));
});

function line(change: Partial<TxnRow>): TxnRow {
  return {
    id: "", accountId: "bank-1", valueDate: "2099-04-20", description: "", merchantKey: "", txnType: "other", amountMinor: -1,
    currency: "EUR", confirmedAt: "", confirmedBy: "", notes: "", linked: false, allocations: [], ...change,
  };
}

void test("a debit is chosen among the money that left a bank account near its day", async (context) => {
  const asked: unknown[] = [];
  const paid: string[] = [];
  const { host, t } = await open(context, "/statements/s1", {
    detail: () => Promise.resolve(detail({ status: "missing_debit", debit: null })),
    debits: (query, debitedMinor) => {
      asked.push([query, debitedMinor]);
      const near = line({ id: "near", description: "DEBITO CARTAO", amountMinor: -5000 });
      return Promise.resolve(query.cursor === undefined
        ? { rows: [near, line({ id: "far", description: "OUTRA", amountMinor: -900 })], next: "two" }
        : { rows: [line({ id: "between", description: "MAIS UMA", amountMinor: -4000 }), near], next: null });
    },
    pay: (id, txnId) => { paid.push(`${id} ${txnId}`); return Promise.resolve(detail()); },
  });
  await click(byRole(host, "button", t("statements.choose_debit")));
  const dialog = byRole(document, "dialog");
  const days = { limit: 20, from: "2099-04-13", to: "2099-04-27" };
  const offered = () => allByRole(dialog, "radio").map((item) => item.getAttribute("value"));
  assert.deepEqual(asked, [[days, 5000]]);
  assert.deepEqual(offered(), ["near", "far"]);
  await click(byRole(dialog, "button", t("kit.rows.more")));
  assert.deepEqual(asked.at(-1), [{ ...days, cursor: "two" }, 5000]);
  assert.deepEqual(offered(), ["near", "between", "far"]);
  assert.equal(document.activeElement?.getAttribute("value"), "between");
  const [near] = allByRole(dialog, "radio");
  assert.ok(near !== undefined);
  await click(near);
  await click(byRole(dialog, "button", t("statements.save_debit")));
  assert.deepEqual(paid, ["s1 near"]);
  assert.equal(allByRole(document, "dialog").length, 0);
  assert.ok(byRole(host, "region", t("statements.debit")).textContent.includes("cartao teste"));
});

void test("a refused debit keeps the window open, and a removal asks first", async (context) => {
  let removed = 0;
  const { host, t } = await open(context, "/statements/s1", {
    debits: () => Promise.resolve({ rows: [line({ id: "near" })], next: null }),
    pay: () => Promise.resolve(refused(409, "conflict")),
    unpay: () => { removed += 1; return Promise.resolve(null); },
  });
  await click(byRole(host, "button", t("statements.change_debit")));
  const dialog = byRole(document, "dialog");
  await click(byRole(dialog, "radio"));
  await click(byRole(dialog, "button", t("statements.save_debit")));
  assert.equal(allByRole(dialog, "alert").some((alert) => alert.textContent !== ""), true);
  await click(byRole(dialog, "button", t("kit.cancel")));
  await click(byRole(host, "button", t("statements.remove_debit")));
  assert.equal(removed, 0);
  await click(byRole(byRole(document, "dialog"), "button", t("statements.remove_debit")));
  assert.equal(removed, 1);
  assert.equal(allByRole(document, "dialog").length, 0);
});
