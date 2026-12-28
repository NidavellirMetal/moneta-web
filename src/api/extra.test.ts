import assert from "node:assert/strict";
import { test } from "node:test";

import type { CashBody } from "../domain/extra.ts";
import { extraActions, loadCashback, loadCashPage, loadReport, saveCash } from "./extra.ts";
import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";

const span = { from: "2099-01-01", to: "2099-12-31", group: "month" as const };
const pending = { count: 0, total_minor: 0 };

function client(status: number, data: unknown, seen: Seen[]) {
  return record(apiReturning(status, data), seen);
}

const annual = { pending, years: [] };
const trend = { pending, points: [] };
const tags = { pending, tags: [] };
const cards = { pending, statements: [] };

void test("each report tab calls its own route", async () => {
  const seen: Seen[] = [];
  const loaded = await loadReport(client(200, annual, seen), "annual", span, "category", "");
  assert.equal(tabOf(loaded), "annual");
  assert.equal(rowAt(seen, 0).path, "/api/v1/reports/annual");
  const series = await loadReport(client(200, trend, seen), "trends", span, "merchant", "LOJA CASA");
  assert.equal(tabOf(series), "trends");
  assert.deepEqual(rowAt(seen, 1).query, { from: span.from, to: span.to, dimension: "merchant", key: "LOJA CASA" });
  const labelled = await loadReport(client(200, tags, seen), "tags", span, "category", "");
  assert.equal(tabOf(labelled), "tags");
  const reconciled = await loadReport(client(200, cards, seen), "cards", span, "category", "");
  assert.equal(tabOf(reconciled), "cards");
  assert.equal(rowAt(seen, 3).path, "/api/v1/reports/card-reconciliation");
});

void test("a report refusal and a blank body stay on the page", async () => {
  const blank = await loadReport(client(200, {}, []), "annual", span, "category", "");
  assert.equal(codeOf(blank), "invalid_body");
  const refused = await loadReport(client(401, { code: "unauthenticated" }, []), "tags", span, "category", "");
  assert.equal(codeOf(refused), "unauthenticated");
  const trend = await loadReport(client(401, { code: "unauthenticated" }, []), "trends", span, "merchant", "LOJA CASA");
  assert.equal(codeOf(trend), "unauthenticated");
  const cardsRefused = await loadReport(client(422, { code: "invalid_body" }, []), "cards", span, "category", "");
  assert.equal(codeOf(cardsRefused), "invalid_body");
});

void test("cashback reads the programmes first, and then the year of one", async () => {
  const seen: Seen[] = [];
  const programs = { items: [{ code: "novo", name: "Novo", active: true }, { code: "old", name: "Antigo", active: false }] };
  const body = { program: "novo", year: 2099, pending, cumulative_minor: 0, statements: [], months: [] };
  const loaded = await loadCashback(sequence(seen, [programs, body]), 2099, "");
  assert.ok("programs" in loaded);
  assert.equal(loaded.programs.length, 2);
  assert.equal(loaded.report?.program, "novo");
  assert.equal(rowAt(seen, 0).path, "/api/v1/cashback/programs");
  assert.deepEqual(rowAt(seen, 1).query, { year: 2099, program: "novo", include_inactive: false });
  await extraActions(sequence(seen, [programs, body])).loadCashback(2099, "old");
  assert.deepEqual(rowAt(seen, 3).query, { year: 2099, program: "old", include_inactive: true });
});

void test("a household without a programme asks for no report", async () => {
  const seen: Seen[] = [];
  assert.deepEqual(await loadCashback(client(200, { items: [] }, seen), 2099, ""), { programs: [], report: null });
  assert.equal(seen.length, 1);
  assert.equal(codeOf(await loadCashback(client(401, { code: "unauthenticated" }, []), 2099, "")), "unauthenticated");
  const broken = await loadCashback(sequence([], [{ items: [{ code: "a", name: "A", active: true }] }, {}]), 2099, "a");
  assert.equal(codeOf(broken), "invalid_body");
});

void test("the cash page reads the report and the form catalogs", async () => {
  const seen: Seen[] = [];
  const api = sequence(seen, [
    { pending, months: [], lines: [] },
    { items: [{ id: "cash-1", name: "Caixa teste", kind: "cash", currency: "EUR" }] },
    { items: [{ code: "conjunta", label: { "pt-PT": "Conjunta", en: "Joint" } }] },
    { items: [{ code: "varias", label: { "pt-PT": "Várias", en: "Other" } }] },
  ]);
  const page = await loadCashPage(api, span);
  assert.equal("catalog" in page ? page.catalog.accounts.length : 0, 1);
  assert.equal(rowAt(seen, 0).path, "/api/v1/reports/cash");
  const refused = await loadCashPage(client(401, { code: "unauthenticated" }, []), span);
  assert.equal(codeOf(refused), "unauthenticated");
  const broken = await loadCashPage(client(200, {}, []), span);
  assert.equal(codeOf(broken), "invalid_body");
});

void test("saving a cash line posts the manual entry", async () => {
  const seen: Seen[] = [];
  const body: CashBody = {
    account_id: "cash-1",
    booking_date: "2099-04-02",
    value_date: "2099-04-02",
    description: "COMPRA LOJA CASA",
    txn_type: "purchase",
    amount_minor: -500,
    currency: "EUR",
    notes: null,
    allocations: [{
      scope_code: "conjunta",
      category_code: "varias",
      subcategory_code: null,
      beneficiary_id: null,
      tags: [],
      amount_minor: -500,
      note: null,
      source: "manual",
    }],
  };
  const saved = await saveCash(client(201, {}, seen), body, false);
  assert.equal(saved, null);
  const posted = rowAt(seen, 0);
  assert.equal(posted.path, "/api/v1/transactions");
  assert.deepEqual(posted.body, { ...body, allow_duplicate: false });
  await saveCash(client(201, {}, seen), body, true);
  assert.deepEqual(rowAt(seen, 1).body, { ...body, allow_duplicate: true });
  const refused = await saveCash(client(422, { code: "cash_account_required" }, []), body, false);
  assert.ok(refused !== null);
  assert.equal(refused.code, "cash_account_required");
  const wired = extraActions(client(200, annual, []));
  const report = await wired.loadReport("annual", span, "category", "");
  assert.equal(tabOf(report), "annual");
});

function tabOf(value: object): string {
  if ("tab" in value && typeof value.tab === "string") {
    return value.tab;
  }
  return "";
}

function rowAt(seen: readonly Seen[], index: number): Seen {
  const row = seen[index];
  assert.ok(row !== undefined);
  return row;
}

function sequence(seen: Seen[], pages: readonly unknown[]) {
  let index = 0;
  return record(fakeApi(() => {
    const data = pages[index] ?? {};
    index += 1;
    return answer(200, data);
  }), seen);
}
