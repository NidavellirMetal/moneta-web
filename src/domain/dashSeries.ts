import { slotOf, type Series } from "./chartOptions.ts";
import type { Dashboard } from "./dashboard.ts";
import type { Locale } from "./format.ts";
import type { TaxCategory } from "./taxonomy.ts";
import { labelText } from "./txnRead.ts";

/**
 * The expense categories in their fixed order, each with its colour, also one
 * that this month does not have. So a category keeps its colour in every month.
 */
export function dashSeries(dashboard: Dashboard, catalog: readonly TaxCategory[], locale: Locale): readonly Series[] {
  const known = catalog.filter((row) => row.kind === "expense").sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
  const labels = new Map([...dashboard.categories, ...known].map((row) => [row.code, labelText(row.label, locale)]));
  const used = [...dashboard.categories, ...dashboard.months.flatMap((month) => month.categories)].map((row) => row.code);
  const order = [...new Set([...known.map((row) => row.code), ...used.sort()])];
  return order.map((code) => ({ code, label: labels.get(code) || code, slot: slotOf(order, code) }));
}
