import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { ExtraActions } from "../api/extra.ts";
import { refused, type Failure } from "../api/outcome.ts";
import type { CashBody, CashPage } from "../domain/extra.ts";
import type { Locale } from "../domain/format.ts";
import { createI18n } from "../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, resize, write } from "../test/roles.ts";
import { CashScreen } from "./CashScreen.tsx";
import { ToastProvider } from "./kit/Toast.tsx";

const NOW = new Date(2099, 3, 2);

const page: CashPage = {
  report: {
    pendingCount: 1,
    pendingMinor: -20,
    months: [
      { period: "2099-03", withdrawalsMinor: 300, recordedMinor: 300, unexplainedMinor: 0 },
      { period: "2099-04", withdrawalsMinor: 500, recordedMinor: 400, unexplainedMinor: 100 },
    ],
    lines: [
      { valueDate: "2099-04-01", merchantKey: "LOJA CASA", amountMinor: -400 },
      { valueDate: "2099-04-02", merchantKey: "CAFE TESTE", amountMinor: -100 },
    ],
  },
  catalog: {
    accounts: [{ id: "cash-1", name: "Caixa teste", currency: "EUR" }],
    scopes: [{ code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }],
    categories: [{ code: "varias", label: { pt: "Várias", en: "Other" } }],
  },
};

interface Options {
  readonly path?: string;
  readonly locale?: Locale;
  readonly load?: ExtraActions["loadCashPage"];
  readonly save?: (body: CashBody, again: boolean) => Promise<Failure | null>;
}

async function open(context: TestContext, { path = "/cash", locale = "en", load, save }: Options = {}) {
  const visited: string[] = [];
  const actions: ExtraActions = {
    loadCashback: () => Promise.resolve(refused(409, "not_found")),
    loadCashPage: load ?? (() => Promise.resolve(page)),
    saveCash: save ?? (() => Promise.resolve(null)),
  };
  const screen = createElement(CashScreen, { path, now: NOW, actions, onNavigate: (to) => { visited.push(to); } });
  const view = await renderWithLocale(createElement(ToastProvider, null, screen), locale);
  context.after(() => { act(() => { view.unmount(); }); });
  const { t } = await createI18n(locale);
  await settle();
  return { host: view.host, t, visited };
}

/** Let the answer arrive, and the focus that follows it. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  });
}

type Opened = Awaited<ReturnType<typeof open>>;

type Label = "cash.amount" | "cash.description" | "cash.date" | "cash.category" | "cash.scope" | "cash.account";

const box = ({ host, t }: Opened, key: Label) => byRole(host, "textbox", t(key));
const menu = ({ host, t }: Opened, key: Label) => byRole(host, "combobox", t(key));

async function fill(shown: Opened, description: string, amount: string): Promise<void> {
  await write(box(shown, "cash.amount"), amount);
  await write(box(shown, "cash.description"), description);
  await write(menu(shown, "cash.category"), "varias");
  await write(menu(shown, "cash.scope"), "conjunta");
}

async function save({ host, t }: Opened): Promise<void> {
  await click(byRole(host, "button", t("cash.save")));
  await settle();
}

void test("a typed expense is saved, and the next one starts at the amount", async (context) => {
  const saved: CashBody[] = [];
  let loads = 0;
  const shown = await open(context, {
    locale: "pt-PT",
    load: () => {
      loads += 1;
      return Promise.resolve(page);
    },
    save: (body) => {
      saved.push(body);
      return Promise.resolve(null);
    },
  });
  await fill(shown, " COMPRA LOJA CASA ", "5,00");
  await save(shown);
  const [body] = saved;
  assert.equal(body?.account_id, "cash-1");
  assert.equal(body.description, "COMPRA LOJA CASA");
  assert.equal(body.amount_minor, -500);
  assert.equal(body.value_date, "2099-04-02");
  assert.equal(loads, 2);
  assert.ok(allByRole(shown.host, "status").some((item) => item.textContent.includes(shown.t("cash.saved"))));
  const amount = box(shown, "cash.amount");
  assert.ok(document.activeElement === amount);
  assert.equal(Reflect.get(amount, "value"), "");
  assert.equal(Reflect.get(menu(shown, "cash.category"), "value"), "varias");
  assert.equal(descriptionOf(amount), "");
});

void test("the next expense can be written while this one is saved", async (context) => {
  let answer: (value: null) => void = () => undefined;
  const shown = await open(context, { save: () => new Promise((resolve) => { answer = resolve; }) });
  await fill(shown, "COMPRA LOJA CASA", "5.00");
  await save(shown);
  await write(box(shown, "cash.description"), "CAFE");
  await act(async () => { answer(null); await Promise.resolve(); });
  await settle();
  assert.equal(Reflect.get(box(shown, "cash.description"), "value"), "CAFE");
  assert.equal(Reflect.get(box(shown, "cash.amount"), "value"), "");
});

void test("an incomplete form names each empty field and goes to the first", async (context) => {
  let posts = 0;
  const shown = await open(context, {
    save: () => {
      posts += 1;
      return Promise.resolve(null);
    },
  });
  await save(shown);
  assert.equal(posts, 0);
  const required = shown.t("login.required");
  for (const field of [box(shown, "cash.amount"), box(shown, "cash.description"), menu(shown, "cash.category"), menu(shown, "cash.scope")]) {
    assert.equal(descriptionOf(field), required);
  }
  assert.ok(document.activeElement === box(shown, "cash.amount"));
  await write(box(shown, "cash.amount"), "1.00");
  await write(box(shown, "cash.date"), "");
  await save(shown);
  assert.ok(document.activeElement === box(shown, "cash.description"));
  assert.equal(descriptionOf(box(shown, "cash.date")), required);
});

void test("the account is asked only when there is a choice", async (context) => {
  const accounts = [...page.catalog.accounts, { id: "cash-2", name: "Cofre teste", currency: "EUR" }];
  const saved: string[] = [];
  const two = await open(context, {
    load: () => Promise.resolve({ ...page, catalog: { ...page.catalog, accounts } }),
    save: (body) => {
      saved.push(body.account_id);
      return Promise.resolve(null);
    },
  });
  await fill(two, "CAFE TESTE", "1.00");
  await save(two);
  assert.ok(document.activeElement === menu(two, "cash.account"));
  await write(menu(two, "cash.account"), "cash-2");
  await save(two);
  assert.deepEqual(saved, ["cash-2"]);
  const one = await open(context);
  assert.equal(allByRole(one.host, "combobox", one.t("cash.account")).length, 0);
  const none = await open(context, { load: () => Promise.resolve({ ...page, catalog: { ...page.catalog, accounts: [] } }) });
  assert.equal(textByTestId(none.host, "cash-no-account"), none.t("cash.no_account"));
  assert.ok(none.host.querySelector("form") === null);
});

void test("a refused save keeps the text and says why", async (context) => {
  const shown = await open(context, {
    load: () => Promise.resolve({ ...page, report: { ...page.report, months: [{ period: "2099-04", withdrawalsMinor: 0, recordedMinor: 0, unexplainedMinor: 0 }], lines: [] } }),
    save: () => Promise.resolve(refused(409, "cash_account_required")),
  });
  assert.equal(textByTestId(shown.host, "cash-empty"), shown.t("cash.none"));
  await fill(shown, "TAXA TESTE", "1.00");
  await save(shown);
  assert.equal(textByTestId(shown.host, "cash-save-error"), shown.t("errors:cash_account_required"));
  assert.equal(Reflect.get(box(shown, "cash.description"), "value"), "TAXA TESTE");
});

void test("an equal cash line is registered again only when the person says so", async (context) => {
  const sent: boolean[] = [];
  const shown = await open(context, {
    save: (_body, again) => {
      sent.push(again);
      return Promise.resolve(again ? null : refused(409, "duplicate_line"));
    },
  });
  const { host, t } = shown;
  await fill(shown, "CAFE TESTE", "1.00");
  await save(shown);
  assert.equal(textByTestId(host, "cash-save-error"), "");
  const dialog = byRole(document, "dialog", t("cash.again_title"));
  assert.ok(dialog.textContent.includes("Apr 2, 2099 · CAFE TESTE · -€1.00"));
  await click(byRole(dialog, "button", t("kit.cancel")));
  assert.deepEqual(sent, [false]);
  await save(shown);
  await click(byRole(byRole(document, "dialog"), "button", t("cash.again")));
  await settle();
  assert.deepEqual(sent, [false, false, true]);
  assert.equal(allByRole(document, "dialog").length, 0);
  assert.ok(document.activeElement === box(shown, "cash.amount"));
});

void test("the newest month and line come first, and each month says what is missing", async (context) => {
  context.after(() => resize(1024));
  await resize(1024);
  const over = { period: "2099-02", withdrawalsMinor: 0, recordedMinor: 50, unexplainedMinor: -50 };
  const quiet = { period: "2099-05", withdrawalsMinor: 0, recordedMinor: 0, unexplainedMinor: 0 };
  const shown = await open(context, { load: () => Promise.resolve({ ...page, report: { ...page.report, months: [over, ...page.report.months, quiet] } }) });
  const { host, t } = shown;
  const rows = allByRole(byRole(host, "table"), "row").map((row) => row.textContent);
  assert.equal(rows.length, 5);
  assert.ok(rows[1]?.includes("April 2099") && rows[1].includes(t("cash.missing", { amount: "€1.00" })));
  assert.ok(rows[2]?.includes(t("cash.even")));
  assert.ok(rows[3]?.includes(t("cash.over", { amount: "€0.50" })));
  assert.ok(rows[4]?.includes("€8.00") && rows[4].includes("€7.50"));
  const lines = textByTestId(host, "cash-lines");
  assert.ok(lines.indexOf("CAFE TESTE") < lines.indexOf("LOJA CASA"));
  await resize(360);
  assert.equal(allByRole(host, "table").length, 0);
  const months = allByRole(byRole(host, "list", t("cash.by_month")), "listitem");
  assert.ok(months[0]?.textContent.includes("April 2099"));
});

void test("the page moves by month or by year, and says how many lines wait", async (context) => {
  const year = await open(context);
  await click(byRole(year.host, "link", year.t("kit.period.previous_year")));
  await click(byRole(year.host, "button", year.t("report.month")));
  await click(byRole(year.host, "link", year.t("dash.review", { count: 1 })));
  assert.deepEqual(year.visited, [
    "/cash?from=2098-01-01&to=2098-12-31",
    "/cash?from=2099-04-01&to=2099-04-30",
    "/review",
  ]);
  const month = await open(context, { path: "/cash?from=2099-02-01&to=2099-02-28" });
  await click(byRole(month.host, "link", month.t("kit.period.next_month")));
  await click(byRole(month.host, "button", month.t("report.year")));
  assert.deepEqual(month.visited, ["/cash?from=2099-03-01&to=2099-03-31", "/cash?from=2099-01-01&to=2099-12-31"]);
});

void test("days that are no whole month open their year", async (context) => {
  const asked: string[] = [];
  await open(context, {
    path: "/cash?from=2098-01-15&to=2098-03-10",
    load: ({ from, to }) => {
      asked.push(from, to);
      return Promise.resolve(page);
    },
  });
  assert.deepEqual(asked, ["2098-01-01", "2098-12-31"]);
});

void test("a failed load can be tried again", async (context) => {
  let calls = 0;
  const { host, t } = await open(context, {
    load: () => {
      calls += 1;
      return Promise.resolve(calls === 1 ? refused(401, "unauthenticated") : page);
    },
  });
  assert.ok(host.querySelector("form") === null);
  await click(byRole(host, "button", t("remote.retry")));
  await settle();
  assert.equal(allByRole(host, "heading", t("cash.new")).length, 1);
});
