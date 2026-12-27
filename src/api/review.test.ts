import assert from "node:assert/strict";
import { test } from "node:test";

import { readReviewPage, withLabels, withParts, type ReviewCard } from "../domain/review.ts";
import { changedCard, confirmCard, confirmMany, loadCatalog, loadPage, readRows, reopenRow, reviewActions, saveCard, skipCards, storeEdits } from "./review.ts";
import { answer, apiReturning, fakeApi, record, type Seen } from "../test/api.ts";

const hash = "a".repeat(64);

const line = {
  id: "line",
  proposal_hash: hash,
  parsed: { description: "COMPRA LOJA CASA", value_date: "2024-01-02", amount_minor: -1000, currency: "EUR" },
  proposal: {
    allocations: [{ scope_code: "conjunta", category_code: "varias", amount_minor: -1000, source: "rule", tags: [] }],
  },
};

function card(): ReviewCard {
  return {
    id: "line",
    groupId: null,
    description: "COMPRA LOJA CASA",
    valueDate: "2024-01-02",
    amountMinor: -1000,
    currency: "EUR",
    hash,
    band: "high",
    defaultScope: false,
    duplicateOf: null,
    parts: [{
      scopeCode: "conjunta",
      categoryCode: "varias",
      subcategoryCode: null,
      beneficiaryId: null,
      tags: [],
      amountMinor: -1000,
      note: null,
      source: "rule",
    }],
  };
}

function client(status: number, data: unknown) {
  return apiReturning(status, data);
}

/** Answer each list request by its band, and record the query. */
function rows(queries: string[], byBand: Readonly<Record<string, unknown>>) {
  return fakeApi((request) => {
    const query = new URL(request.url).searchParams;
    queries.push(`${query.get("status") ?? ""}:${query.get("confidence_band") ?? ""}:${query.get("cursor") ?? ""}:${query.get("batch_id") ?? ""}`);
    return answer(200, byBand[query.get("confidence_band") ?? ""] ?? { items: [] });
  });
}

void test("a list asks for one band at a time and goes past an empty one", async () => {
  const queries: string[] = [];
  const api = rows(queries, { low: { items: [{ ...line, confidence_band: "low" }], next_cursor: "n1" } });
  const first = await loadPage(api, "b1", "decide", null);
  assert.ok("rows" in first);
  assert.deepEqual(first.rows.map((row) => row.id), ["line"]);
  assert.equal(first.next, "1|n1");
  assert.deepEqual(queries, ["pending:medium::b1", "pending:low::b1"]);
  const last = await loadPage(api, "b1", "decide", first.next);
  assert.ok("rows" in last);
  assert.equal(last.next, null);
  assert.equal(queries.at(-1), "pending:low:n1:b1");
});

void test("the lines put aside are the skipped ones, and a refusal is returned", async () => {
  const queries: string[] = [];
  const aside = await loadPage(rows(queries, { "": { items: [{ ...line, status: "skipped", skip_reason: "not_ours" }] } }), "", "aside", null);
  assert.ok("rows" in aside);
  assert.equal(aside.rows[0]?.skipReason, "not_ours");
  assert.deepEqual(queries, ["skipped:::"]);
  const failed = await loadPage(client(401, { code: "unauthenticated" }), "", "high", null);
  assert.equal("code" in failed ? failed.code : "", "unauthenticated");
});

void test("the catalog is the scopes and the categories, and a restore reopens the row", async () => {
  const catalog = await loadCatalog(client(200, { items: [{ id: "s1", code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }] }));
  assert.equal("scopes" in catalog ? catalog.scopes[0]?.code : "", "conjunta");
  const paged = await loadCatalog(fakeApi((request) => {
    const { pathname, searchParams } = new URL(request.url);
    if (!pathname.endsWith("/imports")) {
      return answer(200, { items: [] });
    }
    return searchParams.get("cursor") === "n1"
      ? answer(200, { items: [{ id: "b2", account_name: "Cartão Teste" }], next_cursor: "n1" })
      : answer(200, { items: [{ id: "b1", account_name: "Conta Casa" }], next_cursor: "n1" });
  }));
  assert.deepEqual("accounts" in paged ? [...paged.accounts] : [], [["b1", "Conta Casa"], ["b2", "Cartão Teste"]]);
  const failed = await loadCatalog(client(401, { code: "unauthenticated" }));
  assert.equal("code" in failed ? failed.code : "", "unauthenticated");
  const seen: Seen[] = [];
  assert.deepEqual(await reopenRow(record(client(200, { ...line }), seen), "line"), { ok: true });
  assert.equal(seen.length, 1);
});

void test("confirm, skip, and save follow the response", async () => {
  const confirmed = await confirmCard(client(200, { status: "confirmed", txn_ids: ["t1"] }), card());
  assert.deepEqual(confirmed, { ok: true, txnIds: ["t1"] });
  const moved = await confirmCard(client(409, { code: "proposal_changed", proposal: { hash: "b".repeat(64), allocations: [] } }), card());
  assert.ok(!("ok" in moved));
  assert.equal(moved.code, "proposal_changed");
  assert.equal(changedCard(card(), moved)?.hash, "b".repeat(64));
  const bare = await confirmCard(client(409, { code: "conflict" }), card());
  assert.ok(!("ok" in bare));
  assert.equal(changedCard(card(), bare), null);
  const skipped = await skipCards(client(200, { status: "skipped", count: 2 }), ["line", "fee"], "duplicate");
  assert.equal("ok" in skipped ? skipped.ok : false, true);
  const blocked = await skipCards(client(409, { code: "group_incomplete" }), ["line"], "not_ours");
  assert.equal("code" in blocked ? blocked.code : "", "group_incomplete");
});

void test("a saved line is the one of the answer, and a refusal is returned", async () => {
  const saved = await saveCard(client(200, { ...line, proposal_hash: "c".repeat(64) }), card());
  assert.equal("card" in saved ? saved.card.hash : "", "c".repeat(64));
  assert.deepEqual("card" in saved ? saved.followed : null, []);
  const blank = await saveCard(client(200, {}), card());
  assert.equal("code" in blank ? blank.code : "", "invalid_body");
  const refused = await saveCard(client(422, { code: "invalid_body" }), card());
  assert.equal("code" in refused ? refused.code : "", "invalid_body");
  const wired = reviewActions(client(200, { items: [], batches: [] }));
  const page = await wired.page("", "high", null);
  assert.equal("rows" in page ? page.rows.length : -1, 0);
  assert.deepEqual(await wired.refreshing(""), { waiting: false });
});

void test("an edit saves the purchase only, and its fees come back in the answer", async () => {
  const fee = { ...line, id: "fee", group_id: "line", proposal: { ...line.proposal, link: { type: "fx_fee", parent_row_id: "line" } } };
  const seen: Seen[] = [];
  const api = record(client(200, { ...line, proposal_hash: "b".repeat(64), followed: [{ ...fee, proposal_hash: "c".repeat(64) }] }), seen);
  const stored = readReviewPage({ items: [{ ...line, group_id: "line" }, fee, { ...fee, id: "own", edited: true }] });
  assert.deepEqual(stored.map((row) => row.followsId), [undefined, "line", undefined]);
  const [purchase] = stored;
  assert.ok(purchase !== undefined);
  const drafts = withParts(stored, purchase, withLabels(purchase.parts, 0, { categoryCode: "lazer" }));
  const kept: string[] = [];
  const ready = await storeEdits((row) => saveCard(api, row), drafts, stored, (row) => { kept.push(row.id); });
  assert.deepEqual("length" in ready ? ready.map((row) => row.hash.slice(0, 1)) : [], ["b", "c"]);
  assert.deepEqual([seen.length, kept], [1, ["line", "fee"]]);
});

void test("a fee that a person edits is saved, and a fee that follows is not", async () => {
  const link = { type: "fx_fee", parent_row_id: "line" };
  const fees = ["one", "two"].map((id) => ({ ...line, id, group_id: "line", proposal: { ...line.proposal, link } }));
  const stored = readReviewPage({ items: fees });
  const [one, two] = stored;
  assert.ok(one !== undefined && two !== undefined);
  const drafts = withParts(stored, one, withLabels(one.parts, 0, { categoryCode: "lazer" }));
  const saved: string[] = [];
  const save = (row: ReviewCard) => {
    saved.push(`${row.id}:${row.parts[0]?.categoryCode ?? ""}`);
    return Promise.resolve({ card: { ...row, hash: "b".repeat(64) }, followed: [] });
  };
  await storeEdits(save, [...drafts, { ...two, parts: withLabels(two.parts, 0, { categoryCode: "lazer" }) }], stored, () => undefined);
  assert.deepEqual(saved, ["one:lazer"]);
});

void test("a bulk confirm sends the summary the dialog showed", async () => {
  const summary = {
    byScope: [{ scopeId: "s1", count: 1, totalMinor: -1000 }],
    totalCount: 1,
    totalMinor: -1000,
  };
  const seen: Seen[] = [];
  const posted = await confirmMany(record(client(409, { code: "attestation_mismatch" }), seen), [card()], summary);
  assert.equal("code" in posted ? posted.code : "", "attestation_mismatch");
  const body = seen[0]?.body as { items?: { row_id: string }[]; attestation?: { total_count: number } };
  assert.equal(body.items?.[0]?.row_id, "line");
  assert.equal(body.attestation?.total_count, 1);
  const registered = await confirmMany(client(200, { status: "confirmed", txn_ids: [] }), [card()], summary);
  assert.deepEqual(registered, { ok: true });
});

void test("a grouped confirm names every other member with its own hash", async () => {
  const sent: Request[] = [];
  const api = fakeApi((request) => {
    sent.push(request);
    return answer(200, { status: "confirmed", txn_ids: ["t1"] });
  });
  const fee = { ...card(), id: "fee", groupId: "g1", hash: "d".repeat(64) };
  await confirmCard(api, { ...card(), groupId: "g1" }, [fee]);
  await confirmCard(api, card(), []);
  const bodies = await Promise.all(sent.map(async (request) => await request.json() as Record<string, unknown>));
  assert.deepEqual(bodies[0]?.members, [{ row_id: "fee", proposal_hash: "d".repeat(64) }]);
  assert.equal("members" in (bodies[1] ?? {}), false);
});

void test("a member that is no longer pending is not in the queue", async () => {
  const items = [{ ...line, status: "pending", group_id: "g1" }, { ...line, id: "old", status: "confirmed", group_id: "g1" }];
  const loaded = await loadPage(client(200, { items }), "", "high", null);
  assert.deepEqual("rows" in loaded ? loaded.rows.map((item) => item.id) : [], ["line"]);
});

void test("a second read stops when every line is found, at the end, or on a repeated cursor", async () => {
  const pages: Record<string, { rows: ReviewCard[]; next: string | null }> = {
    "": { rows: [card()], next: "a" },
    a: { rows: [{ ...card(), id: "other" }], next: "a" },
  };
  const asked: (string | null)[] = [];
  const read = (cursor: string | null) => {
    asked.push(cursor);
    return Promise.resolve(pages[cursor ?? ""] ?? { rows: [], next: null });
  };
  const one = await readRows(read, ["line"]);
  assert.deepEqual("code" in one ? [] : one.map((row) => row.id), ["line"]);
  assert.deepEqual(asked, [null]);
  const both = await readRows(read, ["line", "gone"]);
  assert.deepEqual("code" in both ? [] : both.map((row) => row.id), ["line"]);
  assert.equal(asked.length, 3);
  const failed = await readRows(async () => await loadPage(client(401, { code: "unauthenticated" }), "", "high", null), ["line"]);
  assert.equal("code" in failed ? failed.code : "", "unauthenticated");
});
