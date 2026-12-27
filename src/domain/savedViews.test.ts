import assert from "node:assert/strict";
import { test } from "node:test";

import { readViews } from "./savedViews.ts";

void test("the saved views are a list, and a missing text is empty", () => {
  assert.deepEqual(readViews({ items: [{ name: "Férias", page: "transactions", query: "tag=viagem" }, null] }), {
    rows: [{ name: "Férias", page: "transactions", query: "tag=viagem" }, { name: "", page: "", query: "" }],
  });
  assert.equal(readViews({}), null);
  assert.equal(readViews(null), null);
});
