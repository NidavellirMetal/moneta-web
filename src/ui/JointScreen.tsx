import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { HouseholdActions, JointPage } from "../api/household.ts";
import { isoDate } from "../domain/extra.ts";
import { householdWindow, jointHref, reportWindow, type JointPeriod, type PartnerFigures, type ReportWindow } from "../domain/household.ts";
import { categoryFigures } from "./household/figures.ts";
import { PeriodBar } from "./household/PeriodBar.tsx";
import { PeriodChart } from "./household/PeriodChart.tsx";
import { PeriodTable, type Figure } from "./household/PeriodTable.tsx";
import { SettlementCard } from "./household/SettlementCard.tsx";
import { ButtonLink } from "./kit/Button.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { PendingNotice } from "./PendingNotice.tsx";
import { readFor, useLoad } from "./remote.ts";
import { Reloaded, Waiting } from "./Remote.tsx";

const JOINT = "joint";
const EMPTY = "joint-empty";
const PERIODS = "joint-periods";
const CHART = "joint-chart";
const INPUTS = "/settings/inputs";

/** Who owes whom, and what the household spent together. Nothing here registers an imported line. */
export function JointScreen({ path, actions, onNavigate, now = new Date() }: {
  readonly path: string;
  readonly actions: HouseholdActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const today = isoDate(now);
  const asked = reportWindow(path, now);
  const window = householdWindow(asked.to.slice(0, 4), asked.group);
  const { from, to, group } = window;
  const read = useCallback(() => readFor({ from, to, group }, actions.loadJoint({ from, to, group })), [actions, from, to, group]);
  const loaded = useLoad(read, { keep: true });
  const what = t("joint.what");
  return (
    <>
      <PeriodBar prefix={JOINT} window={window} latest={today.slice(0, 4)} href={jointHref} onNavigate={onNavigate} />
      <PendingNotice prefix={JOINT} report={loaded.value?.page.report ?? null} onNavigate={onNavigate} />
      {loaded.value === null
        ? <Waiting prefix={JOINT} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={JOINT} what={what} load={loaded} />
            <SettlementCard page={loaded.value.page} actions={actions} last={loaded.value.query.to} today={today} onChanged={loaded.reload} />
            <Periods page={loaded.value.page} group={loaded.value.query.group} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

function Periods({ page, group, onNavigate }: {
  readonly page: JointPage;
  readonly group: ReportWindow["group"];
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { report } = page;
  const figures = useFigures(report.periods, group);
  if (report.periods.length === 0) {
    return <EmptyState testId={EMPTY} text={t("report.none")} />;
  }
  return (
    <>
      <PeriodChart id={CHART} title={t("joint.chart")} rows={report.periods} places={page} onNavigate={onNavigate} />
      <PeriodTable
        title={t("joint.periods")}
        note={<Notes page={page} group={group} onNavigate={onNavigate} />}
        testId={PERIODS}
        rows={report.periods}
        figures={figures}
        scopeId={page.scopeId}
        onNavigate={onNavigate}
      />
    </>
  );
}

/** Whose the partner columns are, and why a year has no rate. */
function Notes({ page, group, onNavigate }: {
  readonly page: JointPage;
  readonly group: ReportWindow["group"];
  readonly onNavigate: (path: string) => void;
}): ReactNode {
  const { t } = useTranslation();
  const { settlement, periods } = page.report;
  const unrated = group === "year" && periods.every((row) => row.fixedRateBp === null);
  return (
    <>
      {settlement === null ? null : <p className="muted">{t("joint.partner", { name: settlement.partner.name })}</p>}
      {unrated ? <p className="muted">{t("joint.no_rate")}{" "}<ButtonLink variant="quiet" href={INPUTS} onNavigate={onNavigate}>{t("joint.incomes")}</ButtonLink></p> : null}
    </>
  );
}

/** What the page is for comes first, and the categories last, because a wide table scrolls. The two rates belong to a whole year. */
function useFigures(rows: readonly JointPeriod[], group: ReportWindow["group"]): readonly Figure<JointPeriod>[] {
  const { t } = useTranslation();
  const locale = useLocale();
  const partner = (id: string, label: string, read: (figures: PartnerFigures) => number, look?: "signed"): Figure<JointPeriod> => ({
    id, label, look, lead: id === "difference", value: (row) => row.partner === null ? null : read(row.partner),
  });
  const settles = rows.some((row) => row.partner !== null);
  return [
    { id: "total", label: t("report.total"), lead: true, value: (row) => row.totalMinor },
    ...(settles ? [
      partner("received", t("report.received"), (figures) => figures.receivedMinor),
      partner("transferred", t("joint.transferred"), (figures) => figures.transferredMinor, "signed"),
      partner("expenses", t("report.own"), (figures) => figures.expensesMinor),
      partner("contribution", t("joint.contribution"), (figures) => figures.contributionMinor),
      partner("share", t("report.share"), (figures) => figures.shareMinor),
      partner("difference", t("report.difference"), (figures) => figures.differenceMinor, "signed"),
    ] : []),
    ...(group === "year" ? [
      { id: "fixed", label: t("report.fixed"), look: "rate" as const, value: (row: JointPeriod) => row.fixedRateBp },
      { id: "free", label: t("report.discretionary"), look: "rate" as const, value: (row: JointPeriod) => row.discretionaryRateBp },
    ] : []),
    ...categoryFigures(rows, locale),
  ];
}
