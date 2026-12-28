import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import { refused } from "../../api/outcome.ts";
import type { SettingsActions } from "../../api/settings.ts";
import type { Classifier, Income } from "../../domain/settings.ts";
import { shortcutsOn } from "../../domain/shortcuts.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { SettingsScreen } from "./SettingsScreen.tsx";

const OLD: Income = { label: "Rendimento A", monthlyMinor: 150_000, months: 14, from: "2098-01-01" };
const NEXT: Income = { label: "Rendimento B", monthlyMinor: 160_050, months: 12, from: "2099-09-01" };
const LEARNED: Classifier = { version: "v7", trainedAt: "2099-01-02T03:04:05Z", samples: 321, shares: { scope: 9142, label: 8000, three: null } };

async function open(context: TestContext, path: string, given: Partial<SettingsActions> = {}) {
  const log: (readonly unknown[])[] = [];
  const missing = () => Promise.resolve(refused(404, "not_found"));
  const actions: SettingsActions = {
    changePassword: (...args) => { log.push(args); return Promise.resolve(null); },
    incomes: () => Promise.resolve([NEXT, OLD]),
    saveIncomes: (list) => { log.push(list); return Promise.resolve(null); },
    exportCsv: missing,
    classifier: () => Promise.resolve({ active: LEARNED }),
    retrain: missing,
    job: missing,
    ...given,
  };
  const screen = createElement(SettingsScreen, {
    path,
    actions,
    now: new Date(2099, 3, 15),
    onNavigate: (to) => { log.push(["go", to]); },
    onLocale: (locale) => { log.push(["locale", locale]); },
    onEnded: () => { log.push(["ended"]); },
  });
  const view = await renderWithLocale(createElement(ToastProvider, null, screen), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  await act(async () => { await Promise.resolve(); });
  const { t } = await createI18n("en");
  return { host: view.host, t, log };
}

void test("the profile changes the language, and turns the keys off", async (context) => {
  context.after(() => { localStorage.clear(); });
  const { host, t, log } = await open(context, "/settings/profile");
  await click(byRole(host, "button", t("locale.pt")));
  await click(byRole(host, "link", t("set.classifier")));
  assert.deepEqual(log, [["locale", "pt-PT"], ["go", "/settings/classifier"]]);
  await click(byRole(host, "checkbox", t("set.shortcuts")));
  assert.equal(shortcutsOn(localStorage), false);
});

void test("a password is checked here first, and then the session is over", async (context) => {
  const { host, t, log } = await open(context, "/settings/profile");
  const save = () => click(byRole(host, "button", t("set.password_save")));
  const [old, next, again] = [t("set.password_current"), t("set.password_new"), t("set.password_again")].map((name) => byRole(host, "textbox", name));
  assert.ok(old !== undefined && next !== undefined && again !== undefined);
  assert.deepEqual([old, next, again].map((field) => [field.getAttribute("type"), field.getAttribute("autocomplete")]), [["password", "current-password"], ["password", "new-password"], ["password", "new-password"]]);
  await save();
  assert.equal(descriptionOf(old), t("login.required"));
  assert.match(descriptionOf(next), /at least 12 characters/u);
  await write(old, "old phrase");
  await write(next, "a longer phrase");
  await save();
  assert.equal(descriptionOf(again), t("set.password_different"));
  assert.deepEqual(log, []);
  await write(again, "a longer phrase");
  await save();
  assert.deepEqual(log, [["old phrase", "a longer phrase"], ["ended"]]);
  assert.deepEqual([old, next, again].map((field) => (field as HTMLInputElement).value), ["", "", ""]);
});

void test("a wrong password is an error of its field, and another refusal is not", async (context) => {
  for (const [code, own] of [["invalid_credentials", true], ["rate_limited", false]] as const) {
    const { host, t } = await open(context, "/settings/profile", { changePassword: () => Promise.resolve(refused(401, code)) });
    const [old, next, again] = [t("set.password_current"), t("set.password_new"), t("set.password_again")].map((name) => byRole(host, "textbox", name));
    assert.ok(old !== undefined && next !== undefined && again !== undefined);
    await write(old, "old phrase");
    await write(next, "a longer phrase");
    await write(again, "a longer phrase");
    await click(byRole(host, "button", t("set.password_save")));
    assert.equal(descriptionOf(old) === t("set.password_wrong"), own);
    assert.equal(textByTestId(host, "password-error") === "", own);
    assert.equal((next as HTMLInputElement).value, "a longer phrase");
  }
});

void test("the income in force is marked, and an edit saves the whole list", async (context) => {
  const { host, t, log } = await open(context, "/settings/inputs");
  const lines = [...byRole(host, "list", t("set.incomes")).children].map((line) => line.textContent);
  assert.doesNotMatch(lines[0] ?? "", /In force/u);
  assert.match(lines[1] ?? "", /1,?500\.00.*14 months.*In force/u);
  await click(byRole(host, "button", t("set.edit_name", { name: "Rendimento B" })));
  const amount = byRole(host, "textbox", t("set.income_amount"));
  assert.match((amount as HTMLInputElement).value, /1,?600\.50/u);
  await write(byRole(host, "textbox", t("set.income_months")), "13");
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(log, [[OLD, { ...NEXT, months: 13 }]]);
});

void test("a new income is refused until every field is right", async (context) => {
  const { host, t, log } = await open(context, "/settings/inputs");
  await click(byRole(host, "button", t("set.income_new")));
  const dialog = byRole(host, "dialog");
  const save = () => click(byRole(dialog, "button", t("kit.save")));
  const day = byRole(dialog, "textbox", t("set.income_from"));
  await write(byRole(dialog, "textbox", t("set.income_months")), "30");
  await write(day, "1999-01-01");
  await save();
  assert.match(descriptionOf(byRole(dialog, "textbox", t("set.income_months"))), /from 1 to 24/u);
  assert.equal(descriptionOf(day), t("set.day_wrong"));
  await write(day, OLD.from);
  assert.equal(descriptionOf(day), t("set.day_taken"));
  await write(day, "2099-02-01");
  await write(byRole(dialog, "textbox", t("set.income_months")), "14");
  await write(byRole(dialog, "textbox", t("set.income_label")), "Novo");
  await write(byRole(dialog, "textbox", t("set.income_amount")), "0");
  await save();
  assert.deepEqual(log, []);
  await write(byRole(dialog, "textbox", t("set.income_amount")), "1700");
  await save();
  assert.deepEqual(log, [[NEXT, OLD, { label: "Novo", monthlyMinor: 170_000, months: 14, from: "2099-02-01" }]]);
});

void test("an income that was removed can be put back", async (context) => {
  const { host, t, log } = await open(context, "/settings/inputs");
  await click(byRole(host, "button", t("set.remove_name", { name: "Rendimento A" })));
  assert.deepEqual(log, [[NEXT]]);
  await click(byRole(host, "button", t("set.undo")));
  assert.deepEqual(log[1], [NEXT, OLD]);
  const none = await open(context, "/settings/inputs", { incomes: () => Promise.resolve([]) });
  assert.match(textByTestId(none.host, "incomes"), /no reference income yet/u);
});

void test("each change of the incomes starts from the list that was saved last", async (context) => {
  // The list is not read again in time.
  let reads = 0;
  const { host, t, log } = await open(context, "/settings/inputs", {
    incomes: () => { reads += 1; return reads === 1 ? Promise.resolve([NEXT, OLD]) : new Promise(() => undefined); },
  });
  const remove = (name: string) => click(byRole(host, "button", t("set.remove_name", { name })));
  await click(byRole(host, "button", t("set.edit_name", { name: OLD.label })));
  await write(byRole(host, "textbox", t("set.income_months")), "13");
  await click(byRole(host, "button", t("kit.save")));
  await remove("Rendimento B");
  assert.deepEqual(log.at(-1), [{ ...OLD, months: 13 }]);
  await click(byRole(host, "button", t("set.undo")));
  assert.deepEqual(log.at(-1), [NEXT, { ...OLD, months: 13 }]);
  await remove("Rendimento A");
  await remove("Rendimento B");
  assert.deepEqual(log.slice(-2), [[NEXT], []]);
});

void test("the export asks for the days and names the file after them", async (context) => {
  const kept = { create: URL.createObjectURL.bind(URL), revoke: URL.revokeObjectURL.bind(URL) };
  const names: string[] = [];
  const follow = (event: Event) => {
    if (event.target instanceof HTMLAnchorElement && event.target.download !== "") {
      names.push(event.target.download);
    }
  };
  const create = HTMLAnchorElement.prototype.click.bind(HTMLAnchorElement.prototype);
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) { follow({ target: this } as unknown as Event); };
  const given: unknown[] = [];
  URL.createObjectURL = (file) => { given.push(file); return "blob:test"; };
  URL.revokeObjectURL = () => undefined;
  context.after(() => {
    HTMLAnchorElement.prototype.click = create;
    URL.createObjectURL = kept.create;
    URL.revokeObjectURL = kept.revoke;
  });
  const asked: unknown[] = [];
  const file = new Blob(["a,b\n"], { type: "text/csv" });
  const { host, t } = await open(context, "/settings/inputs", { exportCsv: (query) => { asked.push(query); return Promise.resolve({ file }); } });
  await write(byRole(host, "textbox", t("set.to")), "2098-01-01");
  await click(byRole(host, "button", t("set.download")));
  assert.deepEqual(asked, []);
  await write(byRole(host, "textbox", t("set.to")), "2099-06-30");
  await write(byRole(host, "combobox", t("set.dialect")), "rfc4180");
  await click(byRole(host, "button", t("set.download")));
  assert.deepEqual(asked, [{ from: "2099-01-01", to: "2099-06-30", lang: "en", dialect: "rfc4180" }]);
  assert.deepEqual(names, ["moneta-2099-01-01-2099-06-30.csv"]);
  assert.ok(given[0] === file);
});

void test("the classifier says how often it is right, and learns again", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const states = ["waiting", "done"] as const;
  let turn = 0;
  let read = 0;
  const { host, t } = await open(context, "/settings/classifier", {
    classifier: () => { read += 1; return Promise.resolve({ active: LEARNED }); },
    retrain: () => Promise.resolve({ jobId: "j1" }),
    job: () => { const state = states[turn] ?? "done"; turn += 1; return Promise.resolve({ state }); },
  });
  assert.match(textByTestId(host, "classifier-figures"), /scope91\.42%.*category80\.00%/u);
  await click(byRole(host, "button", t("set.retrain")));
  assert.equal(textByTestId(host, "classifier-job"), t("set.training"));
  await act(async () => { context.mock.timers.tick(2000); await Promise.resolve(); await Promise.resolve(); });
  assert.equal(textByTestId(host, "classifier-job"), t("set.trained"));
  assert.equal(read, 2);
});

void test("a classifier that is missing, unmeasured, or failed says so", async (context) => {
  const none = await open(context, "/settings/classifier", { classifier: () => Promise.resolve({ active: null }) });
  assert.equal(textByTestId(none.host, "classifier-none"), none.t("set.classifier_none"));
  const shares = { scope: null, label: null, three: null };
  const dead = await open(context, "/settings/classifier", {
    classifier: () => Promise.resolve({ active: { ...LEARNED, shares } }),
    retrain: () => Promise.resolve({ jobId: "j1" }),
    job: () => Promise.resolve({ state: "dead" }),
  });
  assert.match(textByTestId(dead.host, "classifier"), /too few transactions/u);
  await click(byRole(dead.host, "button", dead.t("set.retrain")));
  assert.equal(textByTestId(dead.host, "classifier-dead"), dead.t("set.training_failed"));
});

void test("after a minute the person can look again", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { host, t } = await open(context, "/settings/classifier", { retrain: () => Promise.resolve({ jobId: "j1" }) });
  await click(byRole(host, "button", t("set.retrain")));
  for (let turn = 0; turn < 30; turn += 1) {
    await act(async () => { context.mock.timers.tick(2000); await Promise.resolve(); await Promise.resolve(); });
  }
  assert.equal(textByTestId(host, "classifier-job"), t("set.training_late"));
  await click(byRole(host, "button", t("set.look_again")));
  assert.equal(textByTestId(host, "classifier-job"), t("set.training"));
});
