import assert from "node:assert/strict";
import { test } from "node:test";

import { dashSeries } from "./dashSeries.ts";
import { readDashboard } from "./dashboard.ts";
import type { TaxCategory } from "./taxonomy.ts";

const category = (code: string, sort: number, kind: TaxCategory["kind"] = "expense"): TaxCategory => ({
  id: `id-${code}`, code, kind, budget: "none", sort, active: true, label: { pt: `${code} pt`, en: `${code} en` },
});

void test("the expense categories follow their own order, and one that is gone comes last", () => {
  const dashboard = readDashboard({
    month: "2099-04",
    categories: [
      { code: "lazer", label: { "pt-PT": "Lazer", en: "Leisure" }, amount_minor: 100, average_minor: 50 },
      { code: "outra", label: { "pt-PT": "Outra", en: "Another" }, amount_minor: 1, average_minor: 0 },
    ],
    months: [{ period: "2099-04", income_minor: 0, categories: [{ code: "antiga", amount_minor: 5 }, { code: "casa", amount_minor: 7 }] }],
  });
  assert.ok(dashboard !== null);
  const catalog = [category("salario", 0, "income"), category("lazer", 20), category("saude", 10), category("casa", 10)];
  assert.deepEqual(dashSeries(dashboard, catalog, "en"), [
    { code: "casa", label: "casa en", slot: 1 },
    { code: "saude", label: "saude en", slot: 2 },
    { code: "lazer", label: "lazer en", slot: 3 },
    { code: "antiga", label: "antiga", slot: 4 },
    { code: "outra", label: "Another", slot: 5 },
  ]);
});
