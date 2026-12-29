import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { accountActions } from "./accounts.ts";
import { isFailure } from "./outcome.ts";

const LISTS = { "GET /api/v1/accounts": { items: [] }, "GET /api/v1/members": { items: [] }, "GET /api/v1/scopes": { items: [] } };

function engine(bodies: Readonly<Record<string, unknown>>, seen: Seen[] = []) {
  return accountActions(record(fakeApi((request) => {
    const body = bodies[`${request.method} ${new URL(request.url).pathname}`];
    return body === undefined ? answer(404, { code: "not_found" }) : answer(200, body);
  }), seen));
}

void test("the page needs the accounts, the members, and the scopes", async () => {
  assert.deepEqual(await engine(LISTS).load(), { accounts: [], members: [], scopes: [] });
  for (const missing of Object.keys(LISTS)) {
    assert.equal(codeOf(await engine({ ...LISTS, [missing]: undefined }).load()), "not_found");
  }
});

void test("each change goes to its own route", async () => {
  const seen: Seen[] = [];
  const actions = engine({
    "POST /api/v1/accounts": {},
    "PATCH /api/v1/accounts/a1": {},
    "POST /api/v1/members": {},
    "PATCH /api/v1/members/m1": {},
    "POST /api/v1/scopes": {},
    "PATCH /api/v1/scopes/s1": {},
    "PUT /api/v1/scopes/s1/shares": {},
  }, seen);
  const account = { name: "Conta Teste", kind: "cash", institution: "Banco Teste", currency: "EUR", default_scope_code: null } as const;
  const member = { display_name: "Membro Teste", kind: "adult", is_settlement_party: true, pays_joint: true } as const;
  const share = { member_id: "m1", share_bp: 10_000, valid_from: "2099-01-01" };
  const results = [
    await actions.createAccount(account),
    await actions.saveAccount("a1", { closed_on: null }),
    await actions.createMember(member),
    await actions.saveMember("m1", { ...member, active: false }),
    await actions.createScope({ code: "joint", label: { "pt-PT": "Teste" }, kind: "joint", member_id: null }),
    await actions.renameScope("s1", { "pt-PT": "Outro" }),
    await actions.saveShares("s1", [share]),
  ];
  assert.deepEqual(results, results.map(() => null));
  assert.deepEqual(seen.map(({ body }) => body), [
    account,
    { closed_on: null },
    member,
    { ...member, active: false },
    { code: "joint", label: { "pt-PT": "Teste" }, kind: "joint", member_id: null },
    { label: { "pt-PT": "Outro" } },
    { shares: [share] },
  ]);
  assert.equal(codeOf(await actions.saveAccount("a2", {})), "not_found");
});

void test("the shares are read by day", async () => {
  const actions = engine({ "GET /api/v1/scopes/s1/shares": { shares: [{ member_id: "m1", share_bp: 10_000, valid_from: "2099-01-01" }] } });
  const sets = await actions.shares("s1");
  assert.ok(!isFailure(sets));
  assert.equal(sets[0]?.parts[0]?.bp, 10_000);
  assert.equal(codeOf(await actions.shares("s2")), "not_found");
});
