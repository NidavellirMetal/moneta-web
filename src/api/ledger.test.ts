import assert from "node:assert/strict";
import { test } from "node:test";

import { addLink, ledgerActions, loadCatalog, loadDetail, loadExplain, loadLines, loadSubcategories, prefillRule, removeLink, saveAllocations, saveNote } from "./ledger.ts";
import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";

const line = {
  id: "line-1",
  account_id: "acc",
  value_date: "2024-01-02",
  merchant_key: "LOJA CASA",
  txn_type: "expense",
  amount_minor: -1000,
  currency: "EUR",
  confirmed_at: "2024-01-03T00:00:00",
  booking_date: "2024-01-02",
  description: "COMPRA LOJA CASA",
  confirmed_by: "user-1",
  allocations: [],
  links: [],
  audit: [],
};

function client(status: number, data: unknown) {
  return apiReturning(status, data);
}

const body = {
  ok: true as const,
  allocations: [{
    scope_code: "conjunta",
    category_code: "varias",
    subcategory_code: null,
    beneficiary_id: null,
    tags: ["viagemteste"],
    amount_minor: -1000,
    note: null,
    source: "manual" as const,
  }],
  attestation: {
    by_scope: [{ scope_id: "s1", count: 1, total_minor: -1000 }],
    total_count: 1,
    total_minor: -1000,
  },
};

void test("the names come from six lists, and one refusal is enough", async () => {
  const seen: Seen[] = [];
  const named = await loadCatalog(record(client(200, { items: [{ id: "x1", code: "x", name: "Nome", display_name: "Pessoa", label: {} }] }), seen));
  assert.ok("members" in named);
  assert.deepEqual(named.members, [{ id: "x1", name: "Pessoa" }]);
  assert.deepEqual(named.users, [{ id: "x1", name: "Pessoa" }]);
  assert.deepEqual(seen.map((call) => call.path).sort(), ["accounts", "categories", "members", "scopes", "tags", "users"].map((name) => `/api/v1/${name}`));
  assert.equal(codeOf(await loadCatalog(client(401, { code: "unauthenticated" }))), "unauthenticated");
});

void test("every tag is read, and a page that is refused refuses the names", async () => {
  const pages = (last: Response) => fakeApi((request) => {
    const url = new URL(request.url);
    if (!url.pathname.endsWith("/tags")) {
      return answer(200, { items: [] });
    }
    const cursor = url.searchParams.get("cursor");
    return cursor === "3" ? last : answer(200, { items: [{ id: `g${cursor ?? ""}`, name: "etiqueta" }], next_cursor: cursor === null ? "2" : "3" });
  });
  const named = await loadCatalog(pages(answer(200, { items: [{ id: "g3", name: "etiqueta" }], next_cursor: "3" })));
  assert.deepEqual("tags" in named ? named.tags.map((tag) => tag.id) : [], ["g", "g2", "g3"]);
  assert.equal(codeOf(await loadCatalog(pages(answer(503, { code: "database_unavailable" })))), "database_unavailable");
});

void test("a page of lines has the rows, the next cursor, and the totals of its filters", async () => {
  const seen: Seen[] = [];
  const api = record(client(200, { items: [line], next_cursor: "b", count: 7, total_minor: -8000 }), seen);
  const page = await loadLines(api, { limit: 50, scope_ids: ["s1"] });
  assert.ok("rows" in page);
  assert.equal(page.rows.length, 1);
  assert.equal(page.next, "b");
  assert.deepEqual(page.totals, { count: 7, totalMinor: -8000 });
  assert.deepEqual(seen[0]?.query, { limit: 50, scope_ids: ["s1"] });
  assert.equal(codeOf(await loadLines(client(422, { code: "invalid_cursor" }), { limit: 50 })), "invalid_cursor");
});

void test("the subcategories of a category are read page after page", async () => {
  const seen: Seen[] = [];
  const api = record(fakeApi((request) => {
    const cursor = new URL(request.url).searchParams.get("cursor");
    const item = { id: `u${cursor ?? ""}`, category_id: "c1", code: "x", label: {} };
    return answer(200, { items: [item], next_cursor: cursor === null ? "2" : null });
  }), seen);
  const read = await loadSubcategories(api, "c1");
  assert.deepEqual("rows" in read ? read.rows.map((row) => row.id) : [], ["u", "u2"]);
  assert.deepEqual(seen.map((call) => call.query), [{ limit: 200 }, { limit: 200, cursor: "2" }]);
  assert.equal(codeOf(await loadSubcategories(client(200, {}), "c1")), "invalid_body");
});

void test("a detail and a save follow the response status", async () => {
  const detail = await loadDetail(client(200, line), "line-1");
  assert.equal("description" in detail ? detail.description : "", "COMPRA LOJA CASA");
  const missing = await loadDetail(client(404, { code: "not_found" }), "line-1");
  assert.equal("code" in missing ? missing.code : "", "not_found");
  const blank = await loadDetail(client(200, {}), "line-1");
  assert.equal("code" in blank ? blank.code : "", "invalid_body");
  const saved = await saveAllocations(client(200, line), "line-1", body);
  assert.equal("id" in saved ? saved.id : "", "line-1");
  const blocked = await saveAllocations(client(409, { code: "attestation_mismatch" }), "line-1", { ...body, attestation: null });
  assert.equal("code" in blocked ? blocked.code : "", "attestation_mismatch");
  const empty = await saveAllocations(client(200, null), "line-1", { ...body, attestation: null });
  assert.equal("code" in empty ? empty.code : "", "invalid_body");
});

void test("a note and a link are sent as the engine takes them", async () => {
  const seen: Seen[] = [];
  const noted = await saveNote(record(client(200, { ...line, notes: "Nota" }), seen), "line-1", null);
  assert.equal("notes" in noted ? noted.notes : "", "Nota");
  const link = { fromId: "line-1", toId: "line-2", linkType: "refund" } as const;
  assert.deepEqual(await addLink(record(client(201, {}), seen), link), { linked: true });
  assert.equal(codeOf(await addLink(client(409, { code: "conflict" }), link)), "conflict");
  assert.deepEqual(await removeLink(record(client(200, null), seen), "line-1", "link-1"), { linked: false });
  assert.equal(codeOf(await removeLink(client(404, { code: "not_found" }), "line-1", "link-1")), "not_found");
  assert.deepEqual(seen.map((call) => [call.path, call.body]), [
    ["/api/v1/transactions/{txn_id}", { notes: null }],
    ["/api/v1/transactions/{txn_id}/links", { to_txn_id: "line-2", link_type: "refund" }],
    ["/api/v1/transactions/{txn_id}/links/{link_id}", undefined],
  ]);
});

void test("labels for many lines go in one request", async () => {
  const seen: Seen[] = [];
  const sent = { ids: ["line-1", "line-2"], add_tags: ["viagemteste"] };
  assert.deepEqual(await ledgerActions(record(client(200, { updated: 2 }), seen)).bulk(sent), { updated: true });
  assert.deepEqual(seen.map((call) => [call.method, call.path, call.body]), [["POST", "/api/v1/transactions:bulk-update", sent]]);
  assert.equal(codeOf(await ledgerActions(client(409, { code: "attestation_mismatch" })).bulk(sent)), "attestation_mismatch");
});

void test("ledger actions reuse the page loader", async () => {
  const wired = ledgerActions(client(200, { items: [], next_cursor: null }));
  const page = await wired.lines({ limit: 1 });
  assert.equal("rows" in page ? page.rows.length : -1, 0);
  assert.ok("scopes" in await wired.catalog());
  assert.deepEqual(await wired.subcategories("c1"), { rows: [] });
  const detail = await wired.detail("line-1");
  assert.equal("code" in detail ? detail.code : "", "invalid_body");
  const saved = await wired.save("line-1", { ...body, attestation: null });
  assert.equal("code" in saved ? saved.code : "", "invalid_body");
  const explained = await wired.explain("line-1");
  assert.equal("code" in explained ? explained.code : "", "invalid_body");
});

void test("an explanation names the rule and a prefill is not saved", async () => {
  const document = {
    step: "linker",
    linker: "refund",
    rule: { id: "r1", version: 1, tag_rules: [], tags: [], trace: [] },
    inactive_higher: "no",
    history: null,
    model: null,
    stale_rule_version: false,
    current: null,
    items: [{ id: "f1", rule_id: "r1", code: "high_override" }],
  };
  const explained = await loadExplain(client(200, document), "line-1");
  assert.equal("trace" in explained ? explained.trace.linker : "", "refund");
  assert.equal("override" in explained ? explained.override : false, true);
  const missing = await loadExplain(client(404, { code: "not_found" }), "line-1");
  assert.equal("code" in missing ? missing.code : "", "not_found");
  const draft = await prefillRule(client(200, { match: { all: [] }, action: { type: "classify" } }), "line-1");
  assert.equal("draft" in draft, true);
  const refused = await prefillRule(client(404, { code: "not_found" }), "line-1");
  assert.equal("code" in refused ? refused.code : "", "not_found");
});
