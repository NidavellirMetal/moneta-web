import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { AccountActions, HouseholdSetup } from "../../api/accounts.ts";
import { refused } from "../../api/outcome.ts";
import type { Account, Member, Scope, ShareSet } from "../../domain/accounts.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { AccountsScreen } from "./AccountsScreen.tsx";

const ANA: Member = { id: "m1", name: "Membro Fixturea", kind: "adult", settles: true, pays: true, active: true };
const BRUNO: Member = { id: "m2", name: "Membro Fixtureb", kind: "adult", settles: true, pays: false, active: true };
const RUI: Member = { id: "m3", name: "Membro Fixturec", kind: "child", settles: false, pays: false, active: false };
const JOINT: Scope = { id: "s1", code: "joint", label: { pt: "Conjunta", en: "Shared" }, joint: true, memberId: "" };
const OWN: Scope = { id: "s2", code: "personal_a", label: { pt: "Pessoal A", en: "" }, joint: false, memberId: "m1" };
const BANK: Account = { id: "a1", name: "Conta Teste", kind: "checking", institution: "Banco Teste", currency: "EUR", scopeId: "s1", last4: "1234", closedOn: "", merchantKey: "" };
const CARD: Account = { ...BANK, id: "a2", name: "Cartão Teste", kind: "credit_card", scopeId: "", last4: "", merchantKey: "CARTAO TESTE" };
const OLD: Account = { ...BANK, id: "a3", name: "Conta Antiga", scopeId: "", closedOn: "2098-01-02" };
const PAGE: HouseholdSetup = { accounts: [BANK, CARD, OLD], members: [ANA, BRUNO, RUI], scopes: [JOINT, OWN] };

interface Sent {
  readonly name: string;
  readonly args: readonly unknown[];
}

async function open(context: TestContext, path: string, { page = PAGE, sets = [], fails = false }: {
  readonly page?: HouseholdSetup;
  readonly sets?: readonly ShareSet[];
  readonly fails?: boolean;
} = {}) {
  const sent: Sent[] = [];
  const write = (name: string) => (...args: readonly unknown[]) => {
    sent.push({ name, args });
    return Promise.resolve(fails ? refused(409, "conflict") : null);
  };
  const actions: AccountActions = {
    load: () => { sent.push({ name: "load", args: [] }); return Promise.resolve(page); },
    createAccount: write("createAccount"),
    saveAccount: write("saveAccount"),
    createMember: write("createMember"),
    saveMember: write("saveMember"),
    createScope: write("createScope"),
    renameScope: write("renameScope"),
    shares: () => Promise.resolve(sets),
    saveShares: write("saveShares"),
  };
  const visited: string[] = [];
  const view = await renderWithLocale(createElement(AccountsScreen, { path, actions, now: new Date(2099, 3, 15), onNavigate: (to) => { visited.push(to); } }), "en");
  context.after(() => { act(() => { view.unmount(); }); });
  await act(async () => { await Promise.resolve(); });
  const { t } = await createI18n("en");
  /** What was written, without the reads. */
  const changes = () => sent.filter(({ name }) => name !== "load");
  return { host: view.host, t, visited, sent, changes };
}

function edit(host: HTMLElement, name: string) {
  return byRole(host, "button", `Edit ${name}`);
}

void test("an account that refuses files is named above the list", async (context) => {
  const { host, t, visited } = await open(context, "/accounts");
  assert.equal(textByTestId(host, "accounts-blocked"), t("accounts.blocked", { count: 1, names: "Cartão Teste" }));
  const lines = allByRole(byRole(host, "list", t("accounts.accounts")), "listitem").map((line) => line.textContent);
  assert.match(lines[0] ?? "", /Current account · Banco Teste · EUR · ends in 1234 · default scope: Shared/u);
  assert.match(lines[1] ?? "", /no default scope.*Refuses imports/u);
  assert.match(lines[2] ?? "", /Closed on/u);
  await click(byRole(host, "link", t("accounts.members")));
  assert.deepEqual(visited, ["/accounts/members"]);
});

void test("an edit sends the scope that was chosen, and reads the page again", async (context) => {
  const { host, t, sent, changes } = await open(context, "/accounts");
  assert.equal(allByRole(host, "status", t("accounts.closed_on")).length, 0);
  await click(edit(host, "Cartão Teste"));
  const dialog = byRole(host, "dialog");
  await write(byRole(dialog, "combobox", t("accounts.scope")), "joint");
  await click(byRole(dialog, "checkbox", t("accounts.forget_merchant", { merchant: "CARTAO TESTE" })));
  await click(byRole(dialog, "button", t("kit.save")));
  assert.deepEqual(changes(), [{ name: "saveAccount", args: ["a2", { default_scope_code: "joint", settlement_merchant_key: null }] }]);
  assert.equal(sent.at(-1)?.name, "load");
  assert.equal(allByRole(host, "dialog").length, 0);
});

void test("a new account needs its name, its bank, and a currency code", async (context) => {
  const { host, t, changes } = await open(context, "/accounts", { page: { ...PAGE, accounts: [] } });
  assert.match(textByTestId(host, "accounts-empty"), /no accounts yet/u);
  await click(byRole(host, "button", t("accounts.new")));
  const dialog = byRole(host, "dialog");
  await write(byRole(dialog, "textbox", t("accounts.currency")), "euro");
  await click(byRole(dialog, "button", t("kit.save")));
  assert.deepEqual(changes(), []);
  assert.equal(document.activeElement === byRole(dialog, "textbox", t("accounts.name")), true);
  assert.equal(descriptionOf(byRole(dialog, "textbox", t("accounts.currency"))), t("accounts.currency_wrong"));
  await write(byRole(dialog, "textbox", t("accounts.name")), "Conta Nova");
  await write(byRole(dialog, "textbox", t("accounts.bank")), "Banco Teste");
  await write(byRole(dialog, "textbox", t("accounts.currency")), "eur");
  await write(byRole(dialog, "combobox", t("accounts.kind")), "cash");
  await click(byRole(dialog, "button", t("kit.save")));
  assert.deepEqual(changes()[0]?.args, [{ name: "Conta Nova", kind: "cash", institution: "Banco Teste", currency: "EUR", default_scope_code: null }]);
});

void test("a refusal stays in the window with what was typed", async (context) => {
  const { host, t } = await open(context, "/accounts", { fails: true });
  await click(edit(host, "Conta Teste"));
  await write(byRole(host, "textbox", t("accounts.name")), "Conta Nova");
  await click(byRole(host, "button", t("kit.save")));
  assert.notEqual(textByTestId(host, "account-error"), "");
  assert.equal((byRole(host, "textbox", t("accounts.name")) as HTMLInputElement).value, "Conta Nova");
});

void test("an adult without a scope gets one with a click", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/members");
  assert.equal(allByRole(host, "button", t("accounts.scope_add_name", { name: ANA.name })).length, 0);
  await click(byRole(host, "button", t("accounts.scope_add_name", { name: BRUNO.name })));
  assert.deepEqual(changes()[0], { name: "createScope", args: [{ code: "personal_membro_fixtureb", label: { "pt-PT": BRUNO.name }, kind: "personal", member_id: "m2" }] });
});

void test("a scope that is refused says why", async (context) => {
  const { host, t } = await open(context, "/accounts/members", { fails: true });
  await click(byRole(host, "button", t("accounts.scope_add_name", { name: BRUNO.name })));
  assert.notEqual(textByTestId(host, "members-scope-error"), "");
});

void test("a child is never part of the settlement", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/members");
  await click(edit(host, BRUNO.name));
  await write(byRole(host, "combobox", t("accounts.member_kind")), "child");
  assert.equal(allByRole(host, "checkbox", t("accounts.settles")).length, 0);
  await click(byRole(host, "checkbox", t("accounts.active")));
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes()[0]?.args, ["m2", { display_name: BRUNO.name, kind: "child", is_settlement_party: false, pays_joint: false, active: false }]);
});

void test("a new member needs a name", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/members", { page: { accounts: [], members: [], scopes: [] } });
  await click(byRole(host, "button", t("accounts.member_new")));
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes(), []);
  await write(byRole(host, "textbox", t("accounts.name")), "Membro Novo");
  await click(byRole(host, "checkbox", t("accounts.pays")));
  await click(byRole(host, "checkbox", t("accounts.settles")));
  assert.equal(allByRole(host, "checkbox", t("accounts.pays")).length, 0);
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes()[0]?.args, [{ display_name: "Membro Novo", kind: "adult", is_settlement_party: false, pays_joint: false }]);
});

void test("one adult is marked as the one who pays the joint bills", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/members");
  assert.equal(textByTestId(host, "members-list").split(t("accounts.pays_short")).length, 2);
  await click(edit(host, BRUNO.name));
  await click(byRole(host, "checkbox", t("accounts.pays")));
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes()[0]?.args, ["m2", { display_name: BRUNO.name, kind: "adult", is_settlement_party: true, pays_joint: true, active: true }]);
});

void test("a scope is renamed in both languages", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/shares");
  assert.match(byRole(host, "list", t("accounts.scopes")).textContent, /Personal, Membro Fixturea · no English name/u);
  await click(edit(host, "Pessoal A"));
  await write(byRole(host, "textbox", t("tax.en")), "Personal A");
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes()[0], { name: "renameScope", args: ["s2", { "pt-PT": "Pessoal A", en: "Personal A" }] });
});

void test("a household without a joint scope can add it", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/shares", { page: { ...PAGE, scopes: [OWN] } });
  await click(byRole(host, "button", t("accounts.joint_new")));
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes(), []);
  await write(byRole(host, "textbox", t("tax.pt")), "Conjunta");
  await click(byRole(host, "button", t("kit.save")));
  assert.deepEqual(changes()[0]?.args, [{ code: "joint", label: { "pt-PT": "Conjunta" }, kind: "joint", member_id: null }]);
});

void test("the shares start as equal parts, and are saved only when they add up", async (context) => {
  const { host, t, changes } = await open(context, "/accounts/shares");
  const first = byRole(host, "textbox", t("accounts.percent_of", { name: ANA.name }));
  assert.equal((first as HTMLInputElement).value, "50");
  assert.match(byRole(host, "region", t("accounts.share_of", { scope: "Shared" })).textContent, /count 0% for each person/u);
  await write(first, "60,5");
  assert.equal(textByTestId(host, "shares-sum"), t("accounts.sum_wrong", { sum: "110.5" }));
  await click(byRole(host, "button", t("accounts.share_save")));
  assert.deepEqual(changes(), []);
  await write(byRole(host, "textbox", t("accounts.percent_of", { name: BRUNO.name })), "39.5");
  assert.equal(textByTestId(host, "shares-sum"), t("accounts.sum_right"));
  await click(byRole(host, "button", t("accounts.share_save")));
  assert.deepEqual(changes()[0]?.args, ["s1", [{ member_id: "m1", share_bp: 6050, valid_from: "2099-04-01" }, { member_id: "m2", share_bp: 3950, valid_from: "2099-04-01" }]]);
});

void test("a share that is written while the others are saved stays", async (context) => {
  const { host, t } = await open(context, "/accounts/shares");
  const first = () => byRole(host, "textbox", t("accounts.percent_of", { name: ANA.name })) as HTMLInputElement;
  act(() => { byRole(host, "button", t("accounts.share_save")).click(); });
  await write(first(), "70");
  await act(async () => { await Promise.resolve(); });
  assert.equal(first().value, "70");
});

void test("the history marks the shares in force, and the form says when it replaces some", async (context) => {
  const parts = (from: string, bp: number) => [{ memberId: "m1", bp, from }, { memberId: "gone", bp: 10_000 - bp, from }];
  const sets = [{ from: "2099-09-01", parts: parts("2099-09-01", 7000) }, { from: "2099-04-01", parts: parts("2099-04-01", 5000) }];
  const { host, t, changes } = await open(context, "/accounts/shares", { sets });
  const [later, present] = [...host.querySelectorAll("[data-testid='shares-history'] li")].map((line) => line.textContent);
  assert.doesNotMatch(later ?? "", /In force/u);
  assert.match(present ?? "", /Membro Fixturea 50 % · .* 50 %.*In force/u);
  assert.ok(host.textContent.includes(t("accounts.share_replaces")));
  assert.deepEqual([...host.querySelectorAll<HTMLInputElement>("[data-testid='shares-percent']")].map((field) => field.value), ["70", "0"]);
  await write(byRole(host, "textbox", t("accounts.percent_of", { name: BRUNO.name })), "x");
  await write(byRole(host, "textbox", t("accounts.share_from")), "");
  await click(byRole(host, "button", t("accounts.share_save")));
  assert.equal(descriptionOf(byRole(host, "textbox", t("accounts.percent_of", { name: BRUNO.name }))), t("accounts.percent_wrong"));
  assert.deepEqual(changes(), []);
});

void test("without an adult in the settlement there is nothing to share", async (context) => {
  const { host } = await open(context, "/accounts/shares", { page: { ...PAGE, members: [RUI] } });
  assert.match(host.textContent, /No active adult takes part/u);
});
