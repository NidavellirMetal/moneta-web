import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";
import { templateActions } from "./templates.ts";

const LABELS = { scopeCode: "conjunta", categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: ["fixo"] };
const SENT = { scope_code: "conjunta", category_code: "varias", subcategory_code: null, beneficiary_id: null, tags: ["fixo"] };

void test("the templates are read page after page", async () => {
  const seen: Seen[] = [];
  const api = record(fakeApi((request) => {
    const cursor = new URL(request.url).searchParams.get("cursor");
    return answer(200, { items: [{ id: `t${cursor ?? "1"}`, name: "Casa", parts: [] }], next_cursor: cursor === null ? "2" : null });
  }), seen);
  const read = await templateActions(api).list();
  assert.deepEqual("rows" in read ? read.rows.map((row) => row.id) : [], ["t1", "t2"]);
  assert.deepEqual(seen.map((call) => call.query), [{ limit: 200 }, { limit: 200, cursor: "2" }]);
  assert.equal(codeOf(await templateActions(apiReturning(200, {})).list()), "invalid_body");
});

void test("each kind of part is sent with its own number", async () => {
  const seen: Seen[] = [];
  const actions = templateActions(record(apiReturning(200, { id: "t1", name: "Casa", parts: [], allocations: [{ amount_minor: -5 }] }), seen));
  const parts = [
    { ...LABELS, share: "fixed", value: 100 }, { ...LABELS, share: "percent", value: 5000 },
    { ...LABELS, share: "ratio", value: 2 }, { ...LABELS, share: "remainder", value: 0 },
  ] as const;
  const wanted = [
    { ...SENT, part: "fixed", minor: 100 }, { ...SENT, part: "percent", bp: 5000 },
    { ...SENT, part: "ratio", weight: 2 }, { ...SENT, part: "remainder" },
  ];
  const saved = await actions.save(null, "Casa", parts);
  assert.equal("name" in saved ? saved.name : "", "Casa");
  await actions.save("t1", "Casa", []);
  const tried = await actions.preview(-1000, { parts });
  assert.equal("shares" in tried ? tried.shares.length : 0, 1);
  await actions.preview(-1000, { id: "t1" });
  assert.deepEqual(await actions.remove("t1", true), { removed: true });
  assert.deepEqual(seen.map((call) => [call.method, call.body ?? call.query]), [
    ["POST", { name: "Casa", parts: wanted }],
    ["PATCH", { name: "Casa", parts: [] }],
    ["POST", { amount_minor: -1000, parts: wanted }],
    ["POST", { amount_minor: -1000, template_id: "t1" }],
    ["DELETE", { disable_rules: true }],
  ]);
});

void test("a refusal keeps its code", async () => {
  const actions = templateActions(apiReturning(422, { code: "percent_sum" }));
  assert.equal(codeOf(await actions.save(null, "Casa", [])), "percent_sum");
  assert.equal(codeOf(await actions.preview(-1, { id: "t1" })), "percent_sum");
  assert.equal(codeOf(await actions.remove("t1", false)), "percent_sum");
});
