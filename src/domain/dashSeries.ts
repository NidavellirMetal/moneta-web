import { slotOf, type Series } from "./chartOptions.ts";
import type { Dashboard } from "./dashboard.ts";
import type { Locale } from "./format.ts";
import type { TaxCategory } from "./taxonomy.ts";
import { labelText, type Bilingual } from "./txnRead.ts";

interface Used {
  readonly code: string;
  readonly label?: Bilingual;
}

/** The series of the dashboard: the month, and the twelve months of the trend. */
export function dashSeries(dashboard: Dashboard, catalog: readonly TaxCategory[], locale: Locale): readonly Series[] {
  return categorySeries([...dashboard.categories, ...dashboard.months.flatMap((month) => month.categories)], catalog, locale);
}

/**
 * The expense categories in their fixed order, each with its colour, also one
 * that no used row has. So a category keeps its colour on every page.
 */
export function categorySeries(used: readonly Used[], catalog: readonly TaxCategory[], locale: Locale): readonly Series[] {
  const known = catalog.filter((row) => row.kind === "expense").sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
  const labels = new Map([...used, ...known].flatMap(({ code, label }) => label === undefined ? [] : [[code, labelText(label, locale)] as const]));
  const order = [...new Set([...known.map((row) => row.code), ...used.map((row) => row.code).sort()])];
  return order.map((code) => ({ code, label: labels.get(code) || code, slot: slotOf(order, code) }));
}
