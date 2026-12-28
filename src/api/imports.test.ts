import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { emptyOptions } from "../domain/csvOptions.ts";
import { importActions } from "./imports.ts";

const file = new File(["a"], "mov.csv");

const stored = {
  id: "b1",
  account_id: "acc",
  account_name: "Conta Casa",
  file_name: "mov.csv",
  status: "open",
  created_at: "2026-12-01T10:00:00Z",
  period_start: "2026-11-01",
  period_end: null,
  pending: 2,
  confirmed: 1,
  skipped: 1,
  lines: 4,
  possible_duplicates: 1,
  balance: { mismatch_count: 1, mismatch_rows: [3, "x"] },
  bands: { high: 1, medium: 1, low: 0 },
  refresh_pending: true,
};

void test("the accounts and the profiles are read together, and a refusal of one is the answer", async () => {
  const seen: Seen[] = [];
  const api = record(fakeApi((request) => answer(200, {
    items: request.url.includes("/accounts")
      ? [{ id: "acc", name: "Conta Casa", currency: "EUR", default_scope_id: "s1" }, { id: "old", name: "Antiga", currency: "EUR", default_scope_id: null }]
      : [{ id: "p1", code: "conta", name: "Conta", parser: "generic_csv", options: { date: "Data" }, account_id: null }, { name: "sem id" }],
  })), seen);
  const catalog = await importActions(api).catalog();
  assert.ok("accounts" in catalog);
  assert.deepEqual(catalog.accounts.map((account) => account.scoped), [true, false]);
  assert.deepEqual(catalog.profiles, [{ id: "p1", code: "conta", name: "Conta", parser: "generic_csv", accountId: null, options: null }]);
  assert.deepEqual(seen.map((call) => call.query), [{ limit: 200 }, { limit: 200 }]);
  assert.equal(codeOf(await importActions(apiReturning(401, { code: "unauthenticated" })).catalog()), "unauthenticated");
});

void test("the history is read page by page, and one import by its id", async () => {
  const seen: Seen[] = [];
  const api = importActions(record(apiReturning(200, { ...stored, items: [stored], next_cursor: "c2" }), seen));
  const page = await api.history(null);
  assert.ok("rows" in page);
  assert.equal(page.next, "c2");
  await api.history("c2");
  const row = await api.read("b1");
  assert.deepEqual(page.rows, [row]);
  assert.deepEqual(row, {
    id: "b1", accountId: "acc", accountName: "Conta Casa", fileName: "mov.csv", status: "open", createdAt: "2026-12-01T10:00:00Z",
    from: "2026-11-01", to: "", pending: 2, confirmed: 1, skipped: 1, lines: 4, possibleDuplicates: 1,
    balance: { count: 1, rows: [3] }, bands: { high: 1, medium: 1, low: 0 }, refreshing: true,
  });
  assert.deepEqual(seen.map((call) => [call.path, call.query]), [
    ["/api/v1/imports", { limit: 50 }],
    ["/api/v1/imports", { limit: 50, cursor: "c2" }],
    ["/api/v1/imports/{batch_id}", undefined],
  ]);
  assert.equal(codeOf(await importActions(apiReturning(200, {})).read("b1")), "invalid_body");
});

void test("the upload posts the form with the token, and names the profile of a CSV", async () => {
  const sent: Request[] = [];
  const api = importActions(fakeApi((request) => {
    sent.push(request);
    return answer(201, { id: "b", status: "open", pending: 1, skipped: 0, possible_duplicates: 2 });
  }, { cookie: () => "__Host-moneta_csrf=abc" }));
  assert.deepEqual(await api.upload("acc", file, null), { id: "b", pending: 1, skipped: 0, possibleDuplicates: 2 });
  await api.upload("acc", file, "p1");
  const [plain, mapped] = sent;
  assert.ok(plain !== undefined && mapped !== undefined);
  assert.equal(plain.headers.get("X-CSRF-Token"), "abc");
  assert.match(plain.headers.get("content-type") ?? "", /^multipart\/form-data; boundary=/u);
  const [first, second] = [await plain.formData(), await mapped.formData()];
  assert.deepEqual([...first.keys()], ["account_id", "file"]);
  assert.equal((first.get("file") as File).name, "mov.csv");
  assert.deepEqual([second.get("account_id"), second.get("profile_id")], ["acc", "p1"]);
});

void test("a refused upload, an expired session, and an odd answer are failures", async () => {
  assert.equal(codeOf(await importActions(apiReturning(422, { code: "bad_date" })).upload("acc", file, null)), "bad_date");
  assert.equal(codeOf(await importActions(apiReturning(201, { pending: 1 })).upload("acc", file, null)), "invalid_body");
  let expired = 0;
  const lost = fakeApi(() => answer(401, { code: "unauthenticated" }), { onUnauthorized: () => { expired += 1; } });
  assert.equal(codeOf(await importActions(lost).upload("acc", file, null)), "unauthenticated");
  assert.equal(expired, 1);
});

void test("a revert says what it changed elsewhere, and is forced only when a person asks", async () => {
  const seen: Seen[] = [];
  const api = importActions(record(apiReturning(200, { id: "b1", status: "reverted", unlinked_count: 2, reopened_count: 1 }), seen));
  assert.deepEqual(await api.revert("b1", false), { unlinked: 2, reopened: 1 });
  await api.revert("b1", true);
  assert.deepEqual(seen.map((call) => call.query), [{ force: false }, { force: true }]);
  assert.equal(codeOf(await importActions(apiReturning(409, { code: "edited_after_confirm" })).revert("b1", false)), "edited_after_confirm");
});

void test("a profile is added, replaced, and deleted, with the options as the engine names them", async () => {
  const options = { ...emptyOptions("EUR"), columns: { booking_date: "Data", value_date: "Data", description: "Texto", amount: "Valor" } };
  const draft = { code: "conta", name: "Conta", parser: "generic_csv", options, account_id: "acc" } as const;
  const sent: [string, string, unknown][] = [];
  const api = importActions(fakeApi(async (request) => {
    sent.push([request.method, new URL(request.url).pathname, request.method === "DELETE" ? null : await request.json()]);
    return request.method === "DELETE" ? new Response(null, { status: 204 }) : answer(200, { ...draft, id: "p1" });
  }));
  const saved = { id: "p1", code: "conta", name: "Conta", parser: "generic_csv", accountId: "acc", options };
  assert.deepEqual(await api.saveProfile(draft, null), saved);
  assert.deepEqual(await api.saveProfile(draft, "p1"), saved);
  assert.deepEqual(await api.removeProfile("p1"), { ok: true });
  assert.deepEqual(sent, [
    ["POST", "/api/v1/import-profiles", draft],
    ["PUT", "/api/v1/import-profiles/p1", draft],
    ["DELETE", "/api/v1/import-profiles/p1", null],
  ]);
  const refusing = importActions(apiReturning(409, { code: "conflict" }));
  assert.equal(codeOf(await refusing.saveProfile(draft, null)), "conflict");
  assert.equal(codeOf(await refusing.removeProfile("p1")), "conflict");
});
