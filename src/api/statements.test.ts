import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { STATEMENT, STATEMENT_DETAIL } from "../test/statements.ts";
import { isFailure } from "./outcome.ts";
import { statementActions } from "./statements.ts";

const ACCOUNTS = { items: [{ id: "card-1", name: "Cartão Teste", kind: "credit_card" }] };

function engine(bodies: Readonly<Record<string, unknown>>, seen: Seen[] = []) {
  return statementActions(record(fakeApi((request) => {
    const body = bodies[`${request.method} ${new URL(request.url).pathname}`];
    return body === undefined ? answer(404, { code: "not_found" }) : answer(body === null ? 204 : 200, body ?? undefined);
  }), seen));
}

void test("the list asks for one year, and for one card when it is chosen", async () => {
  const seen: Seen[] = [];
  const actions = engine({ "GET /api/v1/statements": { items: [STATEMENT] }, "GET /api/v1/accounts": ACCOUNTS }, seen);
  const page = await actions.list({ year: "2099", card: "" });
  assert.ok(!isFailure(page));
  assert.equal(page.rows[0]?.id, "s1");
  assert.deepEqual(page.cards, [{ id: "card-1", name: "Cartão Teste" }]);
  await actions.list({ year: "2098", card: "card-1" });
  const asked = seen.filter((call) => call.path === "/api/v1/statements").map((call) => call.query);
  assert.deepEqual(asked, [{ limit: 200, year: 2099 }, { limit: 200, year: 2098, account_id: "card-1" }]);
});

void test("a list without one of its two reads is a failure", async () => {
  assert.equal(codeOf(await engine({ "GET /api/v1/accounts": ACCOUNTS }).list({ year: "2099", card: "" })), "not_found");
  assert.equal(codeOf(await engine({ "GET /api/v1/statements": { items: [] } }).list({ year: "2099", card: "" })), "not_found");
});

void test("a debit is set and removed on its own statement", async () => {
  const seen: Seen[] = [];
  const debit = "/api/v1/statements/s1/settlement";
  const actions = engine({ "GET /api/v1/statements/s1": STATEMENT_DETAIL, [`PUT ${debit}`]: STATEMENT_DETAIL, [`DELETE ${debit}`]: null }, seen);
  const read = await actions.detail("s1");
  assert.ok(!isFailure(read) && read.debit?.id === "t9");
  const paid = await actions.pay("s1", "t9");
  assert.ok(!isFailure(paid) && paid.id === "s1");
  assert.deepEqual(seen.at(-1)?.body, { txn_id: "t9" });
  assert.equal(await actions.unpay("s1"), null);
  assert.equal(codeOf(await actions.unpay("s2")), "not_found");
});

void test("a debit is money that left a bank account, and one of the same amount is always there", async () => {
  const row = (id: string, minor: number) => ({
    id, account_id: "bank", value_date: "2099-04-20", merchant_key: "X", txn_type: "other", amount_minor: minor, currency: "EUR",
    confirmed_at: "2099-04-21T00:00:00", booking_date: "2099-04-20", description: "X", confirmed_by: "u1", allocations: [], links: [], audit: [],
  });
  const lines = (kinds: readonly string[], seen: Seen[]) => statementActions(record(fakeApi((request) => {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname.endsWith("/accounts")) {
      return answer(200, { items: kinds.map((kind) => ({ id: kind, name: kind, kind })) });
    }
    return answer(200, searchParams.has("amount_min") ? { items: [row("exact", -5000)], next_cursor: null } : { items: [row("other", -1)], next_cursor: "two" });
  }), seen));
  const seen: Seen[] = [];
  const { debits } = lines(["credit_card", "checking", "cash"], seen);
  const first = await debits({ limit: 20, q: "cartao" }, 5000);
  assert.deepEqual(isFailure(first) ? [] : [first.rows.map(({ id }) => id), first.next], [["exact", "other"], "two"]);
  const among = { limit: 20, q: "cartao", account_ids: ["checking"] };
  assert.deepEqual(seen.slice(1).map((call) => call.query), [{ ...among, amount_max: -1 }, { ...among, amount_min: -5000, amount_max: -5000 }]);
  const second = await debits({ limit: 20, cursor: "two" }, 5000);
  assert.deepEqual(isFailure(second) ? [] : second.rows.map(({ id }) => id), ["other"]);
  const without: Seen[] = [];
  assert.deepEqual(await lines(["credit_card"], without).debits({ limit: 20 }, 5000), { rows: [], next: null });
  assert.equal(without.length, 1);
  assert.equal(codeOf(await engine({}).debits({ limit: 20 }, 5000)), "not_found");
  assert.equal(codeOf(await engine({ "GET /api/v1/accounts": { items: [{ id: "a", kind: "checking" }] } }).debits({ limit: 20 }, 5000)), "not_found");
});
