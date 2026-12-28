import { useTranslation } from "react-i18next";

import { categorySeries } from "../../domain/dashSeries.ts";
import { EVERY_LINE, listHref } from "../../domain/filters.ts";
import { spanOf, type CategoryAmount } from "../../domain/household.ts";
import type { Places } from "../../api/household.ts";
import { Columns } from "../charts/Columns.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { usePeriodName } from "./periodName.ts";

/** What was spent in each period, by category, in the colours of the dashboard. One period needs no chart. */
export function PeriodChart({ id, title, rows, places, onNavigate }: {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly { readonly period: string; readonly categories: readonly CategoryAmount[] }[];
  readonly places: Places;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const nameOf = usePeriodName();
  if (rows.length < 2) {
    return null;
  }
  return (
    <Columns
      text={{ id, testId: id, title, empty: t("report.none") }}
      stacks={rows.map(({ period, categories }) => ({
        period,
        short: nameOf(period, "short"),
        label: nameOf(period),
        amounts: Object.fromEntries(categories.map((item) => [item.code, item.amountMinor])),
        href: listHref({ ...EVERY_LINE, ...spanOf(period), scope: places.scopeId }),
      }))}
      series={categorySeries(rows.flatMap((row) => row.categories), places.categories, locale)}
      onNavigate={onNavigate}
    />
  );
}
