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
  assert.equal(codeOf(await actions.lines({ limit: 20 })), "not_found");
});
