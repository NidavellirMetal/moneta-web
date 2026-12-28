import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { formatMonth } from "../../domain/format.ts";
import { monthName } from "../../domain/period.ts";
import { yearLines, type TrendReport, type YearLine } from "../../domain/reports.ts";
import { Lines } from "../charts/Lines.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { PendingNotice } from "../PendingNotice.tsx";
import { useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import type { ReportProps } from "./props.ts";
import { SeriesFields } from "./SeriesFields.tsx";
import { useSeries } from "./useSeries.ts";

const TREND = "reports-trend";
const TOTALS = "reports-trend-totals";
const CATALOG = "reports-series-error";
const EMPTY = "reports-empty";
const CHOOSE = "reports-choose";

/** The months of one category, tag, person, or merchant, with the years before it when asked. */
export function Trends({ query, actions, now, onNavigate }: ReportProps) {
  const { t } = useTranslation();
  const { groups, catalog } = useSeries(actions, query.dimension);
  const name = groups.flatMap((group) => group.options).find((option) => option.key === query.key)?.name ?? query.key;
  return (
    <>
      <SeriesFields query={query} groups={groups} onNavigate={onNavigate} />
      <Alert testId={CATALOG} what={t("reports.series")} failure={catalog.failure} onRetry={catalog.reload} />
      {query.key === ""
        ? <EmptyState testId={CHOOSE} text={t(query.dimension === "merchant" ? "reports.write_first" : "reports.choose_first")} />
        : <Trend query={query} name={name} actions={actions} now={now} onNavigate={onNavigate} />}
    </>
  );
}

function Trend({ query, name, actions, now, onNavigate }: ReportProps & { readonly name: string }) {
  const { t } = useTranslation();
  const { tab, year, years, dimension, key } = query;
  const read = useCallback(() => actions.trend({ tab, year, years, dimension, key }), [actions, tab, year, years, dimension, key]);
  const loaded = useLoad(read);
  const what = t("reports.what");
  if (loaded.value === null) {
    return <Waiting prefix={TREND} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  return (
    <>
      <Reloaded prefix={TREND} what={what} load={loaded} />
      <PendingNotice prefix={TREND} report={loaded.value} onNavigate={onNavigate} />
      <Months report={loaded.value} query={query} name={name} now={now} onNavigate={onNavigate} />
    </>
  );
}

function Months({ report, query, name, now, onNavigate }: Omit<ReportProps, "actions"> & { readonly report: TrendReport; readonly name: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const month = `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const lines = yearLines(report.points, month).filter((line) => totalOf(line) !== 0);
  if (lines.length === 0) {
    return <EmptyState testId={EMPTY} text={t("reports.no_series", { name })} />;
  }
  return (
    <>
      <dl className="stats" data-testid={TOTALS}>
        {lines.map((line) => (
          <div key={line.year} className="stat"><dt>{t("reports.total_of", { year: line.year })}</dt><dd><MoneyCell minor={totalOf(line)} plain /></dd></div>
        ))}
      </dl>
      <Lines
        plain
        text={{ id: TREND, testId: TREND, title: t("reports.by_month", { name }), summary: t("reports.spending_note"), empty: t("reports.no_series", { name }) }}
        moments={Array.from({ length: 12 }, (_, index) => {
          const period = `${query.year}-${String(index + 1).padStart(2, "0")}`;
          return { period, short: monthName(period, locale, "short"), label: query.years === 1 ? formatMonth(period, locale) : monthName(period, locale, "long") };
        })}
        lines={lines.map((line, index) => ({ code: line.year, label: line.year, slot: index + 1, values: line.values }))}
        onNavigate={onNavigate}
      />
    </>
  );
}

function totalOf(line: YearLine): number {
  return line.values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}
