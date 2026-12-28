import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { act } from "react";

import { refused, type Failure } from "../api/outcome.ts";
import type { DashboardBundle } from "../api/dashboard.ts";
import type { Dashboard } from "../domain/dashboard.ts";
import { formatMinor, type Locale } from "../domain/format.ts";
import type { TaxCategory } from "../domain/taxonomy.ts";
import { createI18n } from "../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, nameOf, resize, write } from "../test/roles.ts";
import { DashboardScreen } from "./DashboardScreen.tsx";

const NOW = new Date(2099, 3, 20);
const PATH = "/dashboard";
const LABELS = ["Casa", "Saúde", "Lazer", "Ofertas", "Férias", "Seguros", "Várias"];

const categories: readonly TaxCategory[] = LABELS.map((label, index) => ({
  id: `c${String(index)}`, code: label.toLowerCase(), kind: "expense", budget: "fixed", sort: index, active: true, label: { pt: label, en: `${label} en` },
}));

const board: Dashboard = {
  month: "2099-04",
  incomeMinor: 320000,
  expensesMinor: -214055,
  savingsMinor: 105945,
  savingsRateBp: 3310,
  investedMinor: 30000,
  cashbackMinor: 612,
  pendingCount: 12,
  pendingMinor: -43120,
  categories: categories.map((row, index) => ({ code: row.code, label: row.label, amountMinor: 1000 * (index + 1), averageMinor: 100 })),
  months: [
    { period: "2099-03", incomeMinor: 300000, categories: [{ code: "casa", amountMinor: 2000 }] },
    { period: "2099-04", incomeMinor: 320000, categories: [{ code: "casa", amountMinor: 1000 }, { code: "lazer", amountMinor: 3000 }] },
  ],
  transferMinor: -14530,
  unexplainedMinor: 4000,
  imports: [
    { id: "batch-1", status: "open", createdAt: "2099-04-02T09:30:00" },
    { id: "batch-2", status: "held", createdAt: "soon" },
    { id: "batch-3", status: "done", createdAt: "2099-04-04T00:00:00" },
  ],
  merchants: [{ merchantKey: "LOJA CASA", amountMinor: 2000 }],
};

/** A month without a line, in a ledger that has some. */
const quiet: Dashboard = {
  ...board, incomeMinor: 0, expensesMinor: 0, savingsMinor: 0, savingsRateBp: 0, investedMinor: 0, cashbackMinor: 0,
  pendingCount: 0, pendingMinor: 0, categories: [], transferMinor: 0, unexplainedMinor: 0, merchants: [],
};

const width = window.innerWidth;
beforeEach(async () => { sessionStorage.clear(); await resize(1280); });
afterEach(async () => { await resize(width); });

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

/** The page over answers that arrive one after the other. The last one stays. */
async function show(answers: readonly (Dashboard | Failure)[], locale: Locale = "pt-PT", path = PATH) {
  const visited: string[] = [];
  const asked: string[] = [];
  const load = (month: string): Promise<DashboardBundle | Failure> => {
    const answer = answers[Math.min(asked.length, answers.length - 1)];
    asked.push(month);
    assert.ok(answer !== undefined);
    return Promise.resolve("month" in answer ? { dashboard: answer, categories } : answer);
  };
  const actions = { load };
  const view = await renderWithLocale(<DashboardScreen path={path} now={NOW} actions={actions} onNavigate={(next) => { visited.push(next); }} />, locale);
  await settle();
  return { ...view, visited, asked, t: (await createI18n(locale)).t };
}

const euros = (minor: number, signed = false) => formatMinor(minor, "pt-PT", { signed });

/** Each figure with its name, in the order of the page. */
function figures(host: ParentNode): readonly string[] {
  return [...host.querySelectorAll(".stat")].map((stat) => [...stat.children].map((part) => part.textContent).join(" "));
}

/** The headings and the figures in the order of a screen reader. */
function headings(host: ParentNode): readonly string[] {
  return allByRole(host, "heading").map(nameOf);
}

void test("a wide page has every figure first, and the charts before the small cards", async () => {
  const { host, t, asked, unmount } = await show([board]);
  assert.deepEqual(asked, ["2099-04"]);
  assert.deepEqual(figures(host), [
    `Receitas ${euros(320000, true)}`,
    `Despesas ${euros(-214055)}`,
    `Poupança ${euros(105945, true)} 33,10\u00a0% das receitas`,
    `Investido ${euros(30000)}`,
    `Cashback Cetelem ${euros(612)}`,
  ]);
  assert.deepEqual(headings(host), [t("dash.categories"), t("dash.months"), t("nav.joint"), t("nav.cash"), t("dash.imports"), t("dash.merchants")]);
  const bars = byRole(host, "figure", t("dash.categories"));
  assert.equal(allByRole(bars, "link").length, 7);
  assert.equal(nameOf(byRole(bars, "listitem")), t("dash.average"));
  unmount();
});

void test("a phone starts with what was spent, and shows the largest categories", async () => {
  await resize(320);
  const { host, t, visited, unmount } = await show([board]);
  assert.deepEqual(figures(host).map((text) => text.split(" ")[0]), ["Despesas", "Receitas", "Poupança", "Investido", "Cashback"]);
  assert.deepEqual(headings(host), [t("dash.categories"), t("dash.months"), t("nav.cash"), t("dash.imports"), t("dash.merchants")]);
  assert.equal(textByTestId(host, "dash-pending"), "12 por confirmar");
  const joint = byRole(byRole(host, "group", t("nav.joint")), "link");
  assert.ok(nameOf(joint).startsWith(`Há ${euros(14530)} a transferir.`), nameOf(joint));
  const bars = byRole(host, "figure", t("dash.categories"));
  assert.equal(allByRole(bars, "link").length, 6);
  await click(byRole(bars, "button", "Ver todas (7)"));
  assert.equal(allByRole(bars, "link").length, 7);
  await click(joint);
  assert.deepEqual(visited, ["/joint?from=2099-01-01&to=2099-12-31&group=month"]);
  unmount();
});

void test("the lines that wait are counted, with one action", async () => {
  const { host, visited, unmount } = await show([board]);
  assert.equal(textByTestId(host, "dash-pending"), `12 movimentos por confirmar neste mês (${euros(-43120)}). Os totais podem mudar.`);
  await click(byRole(host, "link", "Rever 12"));
  assert.deepEqual(visited, ["/review"]);
  unmount();
  const one = await show([{ ...board, pendingCount: 1, pendingMinor: -100 }], "en");
  assert.equal(textByTestId(one.host, "dash-pending"), "1 transaction to confirm in this month (-€1.00). Totals may change.");
  one.unmount();
  const none = await show([{ ...board, pendingCount: 0 }]);
  assert.equal(allByRole(none.host, "link").filter((link) => nameOf(link).startsWith("Rever")).length, 0);
  assert.equal(none.host.textContent.includes(none.t("dash.provisional")), false);
  none.unmount();
});

void test("a bar opens the lines of its category in the month, and a column opens its month", async () => {
  const { host, t, visited, unmount } = await show([board]);
  const [largest] = allByRole(byRole(host, "figure", t("dash.categories")), "link");
  assert.ok(largest !== undefined);
  assert.equal(nameOf(largest), `Várias, ${euros(7000)}, Média: ${euros(100)}`);
  await click(largest);
  const [march] = allByRole(byRole(host, "figure", t("dash.months")), "link");
  assert.ok(march !== undefined);
  await click(march);
  assert.deepEqual(visited, ["/transactions?from=2099-04-01&to=2099-04-30&category=c6", "/dashboard?month=2099-03"]);
  unmount();
});

void test("the table of a chart has the numbers of its marks", async () => {
  const { host, t, unmount } = await show([board]);
  const bars = byRole(host, "figure", t("dash.categories"));
  const drawn = allByRole(bars, "link").map((link) => nameOf(link).split(", ")[0]);
  const amounts = allByRole(bars, "link").map((link) => nameOf(link).split(", ")[1]?.replace(/ .*/u, ""));
  await click(byRole(bars, "button", t("kit.chart.table")));
  const rows = allByRole(bars, "row").slice(1).map((row) => [...row.children].map((cell) => cell.textContent));
  assert.deepEqual(rows.map((row) => row[0]), drawn);
  assert.deepEqual(rows.map((row) => row[1]?.slice(1)), amounts);
  unmount();
});

void test("the transfer and the cash say what they are, whichever way the money goes", async () => {
  const { host, t, visited, unmount } = await show([board]);
  const joint = byRole(host, "region", t("nav.joint"));
  assert.ok(joint.textContent.includes(`Há ${euros(14530)} a transferir.Saldo até ao fim de abril de 2099.`), joint.textContent);
  assert.ok(joint.textContent.includes("Provisório"));
  const cash = byRole(host, "region", t("nav.cash"));
  assert.ok(cash.textContent.includes(`${euros(4000)} por justificar.`));
  await click(byRole(cash, "link"));
  assert.deepEqual(visited, ["/cash?from=2099-04-01&to=2099-04-30"]);
  unmount();
  const others = [
    { minor: 0, transfer: t("dash.transfer_none"), left: 0, cash: t("dash.cash_none") },
    { minor: null, transfer: t("dash.transfer_missing"), left: -500, cash: t("dash.cash_over", { amount: euros(500) }) },
  ];
  for (const other of others) {
    const next = await show([{ ...board, transferMinor: other.minor, unexplainedMinor: other.left }]);
    assert.ok(byRole(next.host, "region", t("nav.joint")).textContent.includes(other.transfer));
    assert.ok(byRole(next.host, "region", t("nav.cash")).textContent.includes(other.cash));
    next.unmount();
  }
});

void test("an open import leads to its lines, and another one to the history", async () => {
  const { host, t, visited, unmount } = await show([board]);
  const links = allByRole(byRole(host, "region", t("dash.imports")), "link");
  assert.deepEqual(links.map((link) => link.textContent.replace("\u202f", " ")), ["02/04/2099, 09:30Aberta", "soonheld", "04/04/2099, 00:00Concluída"]);
  assert.deepEqual(links.map((link) => link.getAttribute("href")), ["/review?batch=batch-1", "/import/history", "/import/history"]);
  assert.deepEqual(visited, []);
  const shops = byRole(host, "region", t("dash.merchants"));
  assert.equal(byRole(shops, "listitem").textContent, `LOJA CASA${euros(-2000)}`);
  unmount();
});

void test("the month is chosen from a list or by one step, and stays while it loads", async () => {
  const { host, t, visited, unmount } = await show([refused(409, "not_found"), board], "pt-PT", "/dashboard?month=2099-02");
  const text = t("state.error", { what: t("dash.what") });
  assert.equal(textByTestId(host, "dash-error"), `${text} ${t("errors:not_found")}`);
  const picker = byRole(host, "group", t("kit.period.title"));
  await click(byRole(picker, "link", t("kit.period.previous_month")));
  await write(byRole(picker, "combobox", t("kit.period.month")), "2099-04");
  assert.deepEqual(visited, ["/dashboard?month=2099-01", "/dashboard?month=2099-04"]);
  await click(byRole(host, "button", t("remote.retry")));
  await settle();
  assert.equal(textByTestId(host, "dash-income"), euros(320000, true));
  unmount();
});

void test("a month without anything says so, and a new ledger offers the import", async () => {
  const empty = await show([quiet], "en");
  assert.equal(textByTestId(empty.host, "dash-categories-empty"), "Nothing in April 2099.");
  assert.equal(figures(empty.host)[2], "Savings €0.00");
  assert.ok(byRole(empty.host, "region", empty.t("dash.merchants")).textContent.includes("No expenses in April 2099."));
  empty.unmount();
  const saved = await show([{ ...quiet, incomeMinor: 100, imports: [] }]);
  assert.equal(textByTestId(saved.host, "dash-categories-empty"), "Sem despesas em abril de 2099.");
  assert.ok(byRole(saved.host, "region", saved.t("dash.imports")).textContent.includes(saved.t("dash.no_imports")));
  saved.unmount();
  const first = await show([{ ...quiet, imports: [], months: [] }]);
  assert.ok(textByTestId(first.host, "dash-empty").startsWith(first.t("dash.empty")));
  await click(byRole(first.host, "link", first.t("nav.import")));
  assert.deepEqual(first.visited, ["/import"]);
  assert.deepEqual(figures(first.host), []);
  first.unmount();
});

void test("a load that finishes after the screen leaves does not update it", async () => {
  let finish: (value: DashboardBundle) => void = () => undefined;
  const actions = { load: () => new Promise<DashboardBundle>((resolve) => { finish = resolve; }) };
  const view = await renderWithLocale(<DashboardScreen path={PATH} now={NOW} actions={actions} onNavigate={() => undefined} />, "en");
  assert.equal(textByTestId(view.host, "dash-loading"), "Loading the month");
  view.unmount();
  finish({ dashboard: board, categories });
  await settle();
  assert.equal(view.host.isConnected, false);
});
