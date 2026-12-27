import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, apiReturning, codeOf, fakeApi, offlineApi, record, type Seen } from "../test/api.ts";
import { viewActions } from "./views.ts";

const OTHER = { name: "Março", page: "review", query: "band=low" };
const MINE = { name: "Março", page: "transactions", query: "scope=s1" };

/** An engine that keeps the last list. */
function stored(start: readonly unknown[], seen: Seen[]) {
  let items: unknown = start;
  return viewActions(record(fakeApi(async (request) => {
    if (request.method === "PUT") {
      items = Object.fromEntries(Object.entries(await request.json() as object)).items;
    }
    return answer(200, { items });
  }), seen));
}

void test("the list shows the views of its own page, and a change keeps the others", async () => {
  const seen: Seen[] = [];
  const actions = stored([OTHER, MINE], seen);
  assert.deepEqual(await actions.list(), { rows: [MINE] });
  const added = { name: "Ana", page: "transactions", query: "scope=s2" };
  assert.deepEqual(await actions.save("Ana", "scope=s2"), { rows: [MINE, added] });
  assert.deepEqual(await actions.remove("Março"), { rows: [added] });
  assert.deepEqual(seen.filter((call) => call.method === "PUT").map((call) => call.body), [
    { items: [OTHER, MINE, added] }, { items: [OTHER, added] },
  ]);
});

void test("a name that is there, a full list, and a refusal change nothing", async () => {
  const seen: Seen[] = [];
  assert.equal(codeOf(await stored([MINE], seen).save("Março", "")), "view_name_taken");
  const full = Array.from({ length: 50 }, (_, index) => ({ ...OTHER, name: String(index) }));
  assert.equal(codeOf(await stored(full, seen).save("Março", "")), "too_many_views");
  assert.equal(seen.some((call) => call.method === "PUT"), false);
  assert.equal(codeOf(await viewActions(apiReturning(200, {})).list()), "invalid_body");
  assert.equal(codeOf(await viewActions(offlineApi()).remove("Março")), "offline");
});
