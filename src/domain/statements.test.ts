import assert from "node:assert/strict";
import { test } from "node:test";

import { readCards, readStatementDetail, readStatements, statementHref, statementId, statementQuery, statementsHref } from "./statements.ts";
import { STATEMENT, STATEMENT_DETAIL } from "../test/statements.ts";

const NOW = new Date(2099, 3, 2);

void test("the address holds the year, the card, and the open statement", () => {
  assert.deepEqual(statementQuery("/statements", NOW), { year: "2099", card: "" });
  assert.deepEqual(statementQuery("/statements/s1?year=2098&card=card-1", NOW), { year: "2098", card: "card-1" });
  assert.deepEqual(statementQuery("/statements?year=1800&card=%20", NOW), { year: "2099", card: "" });
  assert.equal(statementsHref({ year: "2098", card: "" }), "/statements?year=2098");
  assert.equal(statementHref("s1", { year: "2098", card: "card-1" }), "/statements/s1?year=2098&card=card-1");
  assert.equal(statementId("/statements/s1?year=2098"), "s1");
  assert.equal(statementId("/statements?year=2098"), "");
});

void test("a statement without one of its amounts is left out", () => {
  const rows = readStatements({ items: [STATEMENT, { ...STATEMENT, amount_debited_minor: null }, { ...STATEMENT, status: "nope" }, { ...STATEMENT, id: "" }, 4] });
  assert.equal(rows?.length, 1);
  assert.equal(rows[0]?.debitedMinor, 5000);
  assert.equal(rows[0].lineCount, 1);
  assert.equal(readStatements({}), null);
});

void test("the detail has its lines and its debit, or none", () => {
  const detail = readStatementDetail(STATEMENT_DETAIL);
  assert.equal(detail?.debit?.accountName, "Conta Teste");
  assert.deepEqual(detail.lines, [{ id: "t1", date: "2099-03-10", description: "LOJA FIXTURE", amountMinor: -5000, cashbackMinor: 50 }]);
  assert.equal(readStatementDetail({ ...STATEMENT_DETAIL, debit: null })?.debit, null);
  assert.equal(readStatementDetail({ ...STATEMENT_DETAIL, debit: {} })?.debit, null);
  assert.deepEqual(readStatementDetail({ ...STATEMENT_DETAIL, lines: [{ txn_id: "t1" }] })?.lines, []);
  assert.equal(readStatementDetail(STATEMENT), null);
  assert.equal(readStatementDetail(null), null);
});

void test("only credit cards have statements", () => {
  const cards = readCards({ items: [{ id: "card-1", name: "Cartão Teste", kind: "credit_card" }, { id: "bank-1", name: "Conta Teste", kind: "checking" }] });
  assert.deepEqual(cards, [{ id: "card-1", name: "Cartão Teste" }]);
  assert.equal(readCards(null), null);
});
