import assert from "node:assert/strict";
import { test } from "node:test";

import type { ReportWindow } from "../domain/household.ts";
import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { householdActions, loadAdults, loadJoint, loadMember } from "./household.ts";

const span: ReportWindow = { from: "2099-01-01", to: "2099-12-31", group: "month" };
const report = { mode: "corrected", group: "month", pending: { count: 0, total_minor: 0 }, periods: [] };
const adjustment = { id: "x1", entry_date: "2099-03-01", label: "Frigorífico", amount_minor: 500, payer_member_id: "a2", payee_member_id: "a1" };

/** The answers of one household, with some routes replaced. */
function household(seen: Seen[], other: Readonly<Record<string, (request: Request) => Response>> = {}) {
  const routes: Readonly<Record<string, (request: Request) => Response>> = {
    "/api/v1/reports/joint": () => answer(200, report),
    "/api/v1/reports/members/a1": () => answer(200, { ...report, periods: [{ period: "2099-04", received_minor: 5000 }] }),
    "/api/v1/scopes": () => answer(200, { items: [{ id: "s0", kind: "joint", member_id: null }, { id: "s1", kind: "personal", member_id: "a1" }] }),
    "/api/v1/categories": () => answer(200, { items: [] }),
    "/api/v1/settings/settlement-adjustments": () => answer(200, { items: [adjustment], next_cursor: null }),
    ...other,
  };
  return record(fakeApi((request) => (routes[new URL(request.url).pathname] ?? (() => answer(404, { code: "not_found" })))(request)), seen);
}

const REFUSED = () => answer(401, { code: "unauthenticated" });

void test("the joint page has the corrected figures, every adjustment, and the joint scope", async () => {
  const seen: Seen[] = [];
  const loaded = await loadJoint(household(seen, {
    "/api/v1/settings/settlement-adjustments": (request) => new URL(request.url).searchParams.has("cursor")
      ? answer(200, { items: [{ ...adjustment, id: "x2" }], next_cursor: null })
      : answer(200, { items: [adjustment], next_cursor: "more" }),
  }), span);
  assert.ok("report" in loaded);
  assert.equal(loaded.scopeId, "s0");
  assert.deepEqual(loaded.adjustments.map((row) => row.id), ["x1", "x2"]);
  const asked = seen.find((call) => call.path === "/api/v1/reports/joint");
  assert.deepEqual(asked?.query, { from: "2099-01-01", to: "2099-12-31", group: "month", mode: "corrected" });
});

void test("a joint page with a part missing is a failure, and not a wrong figure", async () => {
  for (const path of ["/api/v1/reports/joint", "/api/v1/scopes", "/api/v1/categories", "/api/v1/settings/settlement-adjustments"]) {
    assert.equal(codeOf(await loadJoint(household([], { [path]: REFUSED }), span)), "unauthenticated", path);
  }
  assert.equal(codeOf(await loadJoint(household([], { "/api/v1/categories": () => answer(200, {}) }), span)), "invalid_body");
  assert.equal(codeOf(await loadJoint(apiReturning(200, {}), span)), "invalid_body");
});

void test("a member page has the figures and the scope of the adult", async () => {
  const seen: Seen[] = [];
  const page = await loadMember(household(seen), "a1", span);
  assert.ok("report" in page);
  assert.equal(page.report.periods[0]?.receivedMinor, 5000);
  assert.equal(page.scopeId, "s1");
  assert.ok(seen.some((call) => call.path === "/api/v1/reports/members/{member_id}"));
  assert.equal(codeOf(await loadMember(household([], { "/api/v1/scopes": REFUSED }), "a1", span)), "unauthenticated");
  assert.equal(codeOf(await loadMember(household([]), "a9", span)), "not_found");
});

void test("the adult list follows the response", async () => {
  const adults = await loadAdults(apiReturning(200, { items: [{ id: "a1", display_name: "Membro Fixturea", kind: "adult", active: true }] }));
  assert.equal("adults" in adults ? adults.adults[0]?.displayName : "", "Membro Fixturea");
  assert.equal(codeOf(await loadAdults(apiReturning(200, {}))), "invalid_body");
  assert.equal(codeOf(await loadAdults(apiReturning(401, { code: "unauthenticated" }))), "unauthenticated");
});

void test("an adjustment is sent as it was typed, and removed by its id", async () => {
  const seen: Seen[] = [];
  const actions = householdActions(record(apiReturning(200, {}), seen));
  const body = { entry_date: "2099-03-01", label: "Frigorífico", amount_minor: 500, payer_member_id: "a2", payee_member_id: "a1" };
  assert.equal(await actions.addAdjustment(body), null);
  assert.deepEqual(seen[0]?.body, body);
  assert.equal(await actions.removeAdjustment("x1"), null);
  assert.equal(seen[1]?.path, "/api/v1/settings/settlement-adjustments/{adjustment_id}");
  const refusing = householdActions(household([]));
  assert.equal((await refusing.removeAdjustment("x1"))?.code, "not_found");
  assert.ok("report" in await refusing.loadJoint(span));
  assert.ok("report" in await refusing.loadMember("a1", span));
  assert.equal(codeOf(await refusing.loadAdults()), "not_found");
});
