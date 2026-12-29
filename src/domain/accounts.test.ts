import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountCreate,
  accountDraft,
  accountsInOrder,
  accountPatch,
  accountsHref,
  accountTab,
  membersInOrder,
  parsePercent,
  percentText,
  readAccounts,
  readMembers,
  readScopes,
  readShares,
  refusesFiles,
  scopeCode,
  scopesInOrder,
  sharers,
  shareSetOn,
  shareSum,
  withoutScope,
  type Account,
  type Member,
  type Scope,
} from "./accounts.ts";

const ACCOUNT: Account = { id: "a1", name: "Conta Teste", kind: "checking", institution: "Banco Teste", currency: "EUR", scopeId: "s1", last4: "", closedOn: "", merchantKey: "" };
const ADULT: Member = { id: "m1", name: "Membro Teste", kind: "adult", settles: true, pays: true, active: true };
const SCOPE: Scope = { id: "s1", code: "personal_teste", label: { pt: "Teste", en: "" }, joint: false, memberId: "m1" };

void test("each part of the page has its own address", () => {
  assert.deepEqual(["/accounts", "/accounts/members?x=1", "/accounts/shares", "/accounts/other"].map(accountTab), ["accounts", "members", "shares", "accounts"]);
  assert.equal(accountsHref("shares"), "/accounts/shares");
});

void test("a page without rows is refused, and a row that cannot be read is left out", () => {
  for (const read of [readAccounts, readMembers, readScopes, readShares]) {
    assert.equal(read({}), null);
    assert.equal(read(null), null);
  }
  const account = { id: "a1", name: "Conta Teste", kind: "checking", institution: "Banco Teste", currency: "EUR", default_scope_id: "s1", identifier_last4: null, closed_on: null, settlement_merchant_key: null };
  assert.deepEqual(readAccounts({ items: [account, { ...account, id: "" }, { ...account, kind: "loan" }, 3] }), [ACCOUNT]);
  assert.deepEqual(readMembers({ items: [{ id: "m1", display_name: "Membro Teste", kind: "adult", is_settlement_party: true, pays_joint: true, active: true }, { kind: "child" }, { id: "m2", kind: "child" }] }), [
    ADULT,
    { id: "m2", name: "", kind: "child", settles: false, pays: false, active: false },
  ]);
  assert.deepEqual(readScopes({ items: [{ id: "s1", code: "personal_teste", label: { "pt-PT": "Teste", en: null }, kind: "personal", member_id: "m1" }, { id: "s2" }, { code: "x" }] }), [SCOPE]);
});

void test("shares are grouped by their first day, the newest first", () => {
  const part = (member: string, bp: number, from: string) => ({ member_id: member, share_bp: bp, valid_from: from });
  const sets = readShares({ shares: [part("m1", 5000, "2098-01-01"), part("m2", 5000, "2098-01-01"), part("m1", 10_000, "2099-01-01"), part("", 1, "2099-01-01"), part("m1", 0.5, "2099-01-01")] });
  assert.deepEqual(sets?.map(({ from, parts }) => [from, parts.length]), [["2099-01-01", 1], ["2098-01-01", 2]]);
  assert.equal(shareSetOn(sets, "2098-12-31")?.from, "2098-01-01");
  assert.equal(shareSetOn(sets, "2097-12-31"), null);
});

void test("only an open bank account or card without a scope refuses files", () => {
  assert.equal(refusesFiles(ACCOUNT), false);
  assert.equal(refusesFiles({ ...ACCOUNT, scopeId: "" }), true);
  assert.equal(refusesFiles({ ...ACCOUNT, scopeId: "", kind: "credit_card" }), true);
  assert.equal(refusesFiles({ ...ACCOUNT, scopeId: "", kind: "cash" }), false);
  assert.equal(refusesFiles({ ...ACCOUNT, scopeId: "", closedOn: "2099-01-01" }), false);
});

void test("an active adult without a scope is named", () => {
  assert.deepEqual(withoutScope([ADULT], [SCOPE]), []);
  assert.deepEqual(withoutScope([ADULT, { ...ADULT, id: "m2", kind: "child" }, { ...ADULT, id: "m3", active: false }], []), [ADULT]);
});

void test("an edit sends only what changed, and null for what was taken away", () => {
  const before = accountDraft({ ...ACCOUNT, closedOn: "2099-01-01", merchantKey: "CARTAO TESTE" }, [SCOPE]);
  assert.equal(before.scopeCode, "personal_teste");
  assert.deepEqual(accountPatch(before, before), {});
  assert.deepEqual(accountPatch(before, { ...before, scopeCode: "", closedOn: "", merchantKey: "" }), { default_scope_code: null, closed_on: null, settlement_merchant_key: null });
  assert.deepEqual(accountPatch(before, { ...before, name: " Outra ", kind: "cash", institution: "Banco Fixture", currency: "usd" }), { name: "Outra", kind: "cash", institution: "Banco Fixture", currency: "USD" });
  assert.equal(accountPatch(before, { ...before, name: " " }), null);
});

void test("a new account needs a name, a bank, and a currency code", () => {
  const empty = accountDraft(null, []);
  assert.equal(empty.currency, "EUR");
  assert.equal(accountCreate(empty), null);
  const draft = { ...empty, name: "Conta Teste", institution: "Banco Teste" };
  assert.deepEqual(accountCreate(draft), { name: "Conta Teste", kind: "checking", institution: "Banco Teste", currency: "EUR", default_scope_code: null });
  assert.equal(accountCreate({ ...draft, currency: "EURO" }), null);
  assert.equal(accountDraft({ ...ACCOUNT, scopeId: "gone" }, [SCOPE]).scopeCode, "");
});

void test("a scope code is made of the name, and a taken one gets a number", () => {
  assert.equal(scopeCode("personal", " João Ção-Teste ", []), "personal_joao_cao_teste");
  assert.equal(scopeCode("personal", "Teste", [SCOPE, { ...SCOPE, code: "personal_teste_2" }]), "personal_teste_3");
  assert.equal(scopeCode("joint", "", []), "joint");
  assert.match(scopeCode("personal", "a".repeat(90), []), /^[a-z][a-z0-9_]{0,63}$/u);
});

void test("a percentage has up to two decimals, with a comma or a point", () => {
  assert.deepEqual(["50", "33,33", "66.7", " 100 ", "0", "100,01", "-1", "x", "", "1,234"].map(parsePercent), [5000, 3333, 6670, 10_000, 0, null, null, null, null, null]);
  assert.deepEqual([percentText(3333, "pt-PT"), percentText(3333, "en"), percentText(5000, "pt-PT")], ["33,33", "33.33", "50"]);
  assert.equal(shareSum(["33,33", "66,67", "x"]), 10_000);
});

void test("the form has the adults of the settlement, and whoever the newest shares name", () => {
  const child: Member = { ...ADULT, id: "m2", kind: "child", settles: false, pays: false };
  const gone: Member = { ...ADULT, id: "m3", active: false };
  assert.deepEqual(sharers([ADULT, child, gone], []).map(({ id }) => id), ["m1"]);
  assert.deepEqual(sharers([ADULT, child, gone], [{ from: "2099-01-01", parts: [{ memberId: "m3", bp: 1, from: "2099-01-01" }] }]).map(({ id }) => id), ["m1", "m3"]);
});

void test("the lists follow the names, with the adults and the joint scope first", () => {
  const account = (name: string): Account => ({ id: name, name, kind: "cash", institution: "", currency: "EUR", scopeId: "", last4: "", closedOn: "", merchantKey: "" });
  const member = (name: string, kind: "adult" | "child"): Member => ({ id: name, name, kind, settles: false, pays: false, active: true });
  const scope = (pt: string, joint: boolean): Scope => ({ id: pt, code: pt, label: { pt, en: "" }, joint, memberId: "" });
  assert.deepEqual(accountsInOrder(["Zinco", "Água", "Barro"].map(account)).map((row) => row.name), ["Água", "Barro", "Zinco"]);
  assert.deepEqual(membersInOrder([member("Ana", "child"), member("Rui", "adult"), member("Eva", "adult")]).map((row) => row.name), ["Eva", "Rui", "Ana"]);
  assert.deepEqual(scopesInOrder([scope("Ana", false), scope("Casa", true)]).map((row) => row.code), ["Casa", "Ana"]);
});
