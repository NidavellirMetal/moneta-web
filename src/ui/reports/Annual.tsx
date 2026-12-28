import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { AnnualPage } from "../../api/reports.ts";
import type { AnnualYear } from "../../domain/reports.ts";
import { categoryFigures } from "../household/figures.ts";
import { PeriodChart } from "../household/PeriodChart.tsx";
import { PeriodTable, type Figure } from "../household/PeriodTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { PendingNotice } from "../PendingNotice.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import type { ReportProps } from "./props.ts";

const ANNUAL = "reports-annual";
const CHART = "reports-annual-chart";
const YEARS = "reports-annual-years";
const EMPTY = "reports-empty";

/** Every year with spending, by category. */
export function Annual({ actions, onNavigate }: ReportProps) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.annual(), [actions]));
  const what = t("reports.what");
  if (loaded.value === null) {
    return <Waiting prefix={ANNUAL} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  return (
    <>
      <Reloaded prefix={ANNUAL} what={what} load={loaded} />
      <PendingNotice prefix={ANNUAL} report={loaded.value.report} onNavigate={onNavigate} />
      <Years page={loaded.value} onNavigate={onNavigate} />
    </>
  );
}

function Years({ page, onNavigate }: { readonly page: AnnualPage; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { years } = page.report;
  if (years.length === 0) {
    return <EmptyState testId={EMPTY} text={t("reports.no_spending")} />;
  }
  const figures: readonly Figure<AnnualYear>[] = [
    { id: "total", label: t("reports.total"), lead: true, value: (row) => row.totalMinor },
    ...categoryFigures(years, locale),
  ];
  return (
    <>
      <PeriodChart id={CHART} title={t("reports.by_year")} rows={years} places={{ categories: page.categories, scopeId: "" }} onNavigate={onNavigate} />
      <PeriodTable title={t("reports.years")} testId={YEARS} rows={years} figures={figures} scopeId="" onNavigate={onNavigate} />
    </>
  );
}
