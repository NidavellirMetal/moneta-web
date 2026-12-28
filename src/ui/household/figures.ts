import type { Locale } from "../../domain/format.ts";
import type { CategoryAmount } from "../../domain/household.ts";
import { labelText } from "../../domain/txnRead.ts";
import type { Figure } from "./PeriodTable.tsx";

/** One figure for each category that some period used. The engine also sends the ones without an amount. */
export function categoryFigures<Row extends { readonly categories: readonly CategoryAmount[] }>(rows: readonly Row[], locale: Locale): readonly Figure<Row>[] {
  const used = new Map(rows.flatMap((row) => row.categories).filter((item) => item.amountMinor !== 0).map((item) => [item.code, item.label]));
  const order = [...new Set(rows.flatMap((row) => row.categories.map((item) => item.code)))];
  return order.flatMap((code) => {
    const label = used.get(code);
    return label === undefined ? [] : [{
      id: `category-${code}`,
      label: labelText(label, locale) || code,
      value: (row: Row) => row.categories.find((item) => item.code === code)?.amountMinor ?? 0,
    }];
  });
}
