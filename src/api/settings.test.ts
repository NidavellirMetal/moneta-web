import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { settingsActions } from "./settings.ts";

const INCOME = { label: "Salário teste", monthly_minor: 100_000, months_per_year: 14, valid_from: "2099-01-01" };
const JOB = { id: "j1", kind: "retrain_model", status: "queued" };

function engine(bodies: Readonly<Record<string, unknown>>, seen: Seen[] = []) {
  return settingsActions(record(fakeApi((request) => {
    const body = bodies[`${request.method} ${new URL(request.url).pathname}`];
    return body === undefined ? answer(404, { code: "not_found" }) : answer(body === null ? 204 : 200, body ?? undefined);
  }), seen));
}

void test("a password change sends both passwords", async () => {
  const seen: Seen[] = [];
  assert.equal(await engine({ "POST /api/v1/auth/password": null }, seen).changePassword("old phrase", "a new longer phrase"), null);
  assert.deepEqual(seen[0]?.body, { current_password: "old phrase", new_password: "a new longer phrase" });
});

void test("the incomes are saved as one list", async () => {
  const seen: Seen[] = [];
  const path = "/api/v1/settings/reference-income";
  const actions = engine({ [`GET ${path}`]: { items: [INCOME] }, [`PUT ${path}`]: { items: [] } }, seen);
  const incomes = await actions.incomes();
  assert.ok(Array.isArray(incomes));
  assert.equal(await actions.saveIncomes(incomes), null);
  assert.deepEqual(seen[1]?.body, { items: [INCOME] });
});

void test("the export keeps every byte, and a refusal stays one", async () => {
  const query = { from: "2099-01-01", to: "2099-12-31", lang: "en", dialect: "rfc4180" } as const;
  // Excel reads the letters with an accent right only with the byte order mark in front.
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x3b, 0xc3, 0xa7, 0x0a]);
  const csv = settingsActions(fakeApi(() => new Response(bytes, { headers: { "content-type": "text/csv" } })));
  const sent = await csv.exportCsv(query);
  assert.ok("file" in sent);
  assert.deepEqual(new Uint8Array(await sent.file.arrayBuffer()), bytes);
  const nothing = await settingsActions(fakeApi(() => answer(200))).exportCsv(query);
  assert.ok("file" in nothing);
  assert.equal(nothing.file.size, 0);
  assert.equal(codeOf(await engine({}).exportCsv(query)), "not_found");
});

void test("a household without a classifier is no failure", async () => {
  assert.deepEqual(await engine({}).classifier(), { active: null });
  assert.equal(codeOf(await engine({ "GET /api/v1/model": {} }).classifier()), "invalid_body");
  const ready = await engine({ "GET /api/v1/model": { version: "v1", trained_at: "2099-01-02T03:04:05Z", n_samples: 5, metrics: {} } }).classifier();
  assert.ok("active" in ready && ready.active?.samples === 5);
});

void test("a retrain gives a job to follow", async () => {
  const actions = engine({ "POST /api/v1/model:retrain": JOB, "GET /api/v1/jobs/j1": { ...JOB, status: "done" } });
  assert.deepEqual(await actions.retrain(), { jobId: "j1" });
  assert.deepEqual(await actions.job("j1"), { state: "done" });
  assert.equal(codeOf(await actions.job("j2")), "not_found");
  assert.equal(codeOf(await engine({}).retrain()), "not_found");
});
