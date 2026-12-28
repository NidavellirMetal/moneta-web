import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";

import type { HouseholdActions, MemberPage } from "../api/household.ts";
import { isoDate } from "../domain/extra.ts";
import { householdWindow, memberHref, memberIdFrom, reportWindow, type Adult, type MemberPeriod, type ReportWindow } from "../domain/household.ts";
import { categoryFigures } from "./household/figures.ts";
import { PeriodBar } from "./household/PeriodBar.tsx";
import { PeriodChart } from "./household/PeriodChart.tsx";
import { PeriodTable, type Figure } from "./household/PeriodTable.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import { Tabs } from "./kit/Tabs.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { PendingNotice } from "./PendingNotice.tsx";
import { useLoad } from "./remote.ts";
import { Reloaded, Waiting } from "./Remote.tsx";

const MEMBERS = "members";
const MEMBERS_EMPTY = "members-empty";
const LIST = "members-list";
const MEMBER = "member";
const EMPTY = "member-empty";
const PERIODS = "member-periods";
const CHART = "member-chart";

/**
 * One adult's report, under the list of adults. The bare list moves on to the
 * first one. Nothing here registers an imported line.
 */
export function MemberScreen({ path, actions, onNavigate, onReplace, now = new Date() }: {
  readonly path: string;
  readonly actions: HouseholdActions;
  readonly onNavigate: (path: string) => void;
  /** Show another address without a history entry. */
  readonly onReplace: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const id = memberIdFrom(path);
  const asked = reportWindow(path, now);
  const window = householdWindow(asked.to.slice(0, 4), asked.group);
  const loaded = useLoad(useCallback(() => actions.loadAdults(), [actions]));
  const what = t("member.list");
  useFirstAdult(id, loaded.value?.adults[0], window, onReplace);
  if (loaded.value === null && id === "") {
    return <Waiting prefix={MEMBERS} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  return (
    <>
      <Reloaded prefix={MEMBERS} what={what} load={loaded} />
      <Adults adults={loaded.value?.adults ?? null} current={id} window={window} onNavigate={onNavigate} />
      {id === "" ? null : <Report id={id} window={window} latest={isoDate(now).slice(0, 4)} actions={actions} onNavigate={onNavigate} />}
    </>
  );
}

/** On the bare list, move to the first adult. It stays when there is none. */
function useFirstAdult(id: string, first: Adult | undefined, window: ReportWindow, onReplace: (path: string) => void): void {
  const target = id === "" && first !== undefined ? memberHref(first.id, window) : null;
  useEffect(() => {
    if (target !== null) {
      onReplace(target);
    }
  }, [target, onReplace]);
}

function Adults({ adults, current, window, onNavigate }: {
  /** Null while the list loads. */
  readonly adults: readonly Adult[] | null;
  readonly current: string;
  readonly window: ReportWindow;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  if (adults === null) {
    return null;
  }
  return adults.length === 0
    ? <EmptyState testId={MEMBERS_EMPTY} text={t("member.none")} />
    : <Tabs label={t("member.adults")} items={adults.map(({ id, displayName }) => ({ id, label: displayName, href: memberHref(id, window) }))} current={current} testId={LIST} onNavigate={onNavigate} />;
}

function Report({ id, window, latest, actions, onNavigate }: {
  readonly id: string;
  readonly window: ReportWindow;
  readonly latest: string;
  readonly actions: HouseholdActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { from, to, group } = window;
  const read = useCallback(() => actions.loadMember(id, { from, to, group }), [actions, id, from, to, group]);
  const loaded = useLoad(read);
  const what = t("member.what");
  return (
    <>
      <PeriodBar prefix={MEMBER} window={window} latest={latest} href={(next) => memberHref(id, next)} onNavigate={onNavigate} />
      <PendingNotice prefix={MEMBER} report={loaded.value?.report ?? null} onNavigate={onNavigate} />
      {loaded.value === null
        ? <Waiting prefix={MEMBER} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={MEMBER} what={what} load={loaded} />
            <Periods page={loaded.value} group={group} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

function Periods({ page, group, onNavigate }: {
  readonly page: MemberPage;
  readonly group: ReportWindow["group"];
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { periods } = page.report;
  const figures = useFigures(periods, group);
  if (periods.length === 0) {
    return <EmptyState testId={EMPTY} text={t("report.none")} />;
  }
  return (
    <>
      <PeriodChart id={CHART} title={t("member.chart")} rows={periods} places={page} onNavigate={onNavigate} />
      <PeriodTable title={t("member.periods")} testId={PERIODS} rows={periods} figures={figures} scopeId={page.scopeId} onNavigate={onNavigate} />
    </>
  );
}

/** What came in, what the adult spent alone and together, and what is left, and then the categories. The rates belong to a whole year. */
function useFigures(rows: readonly MemberPeriod[], group: ReportWindow["group"]): readonly Figure<MemberPeriod>[] {
  const { t } = useTranslation();
  const locale = useLocale();
  return [
    { id: "received", label: t("report.received"), lead: true, value: (row) => row.receivedMinor },
    { id: "own", label: t("report.own"), value: (row) => row.ownMinor },
    { id: "share", label: t("report.share"), value: (row) => row.shareMinor },
    { id: "expenses", label: t("member.spent"), value: (row) => -row.expensesMinor },
    { id: "difference", label: t("member.left"), look: "signed", lead: true, value: (row) => row.differenceMinor },
    { id: "invested", label: t("member.invested"), value: (row) => row.investedMinor },
    ...(group === "year" ? [
      { id: "fixed", label: t("report.fixed"), look: "rate" as const, value: (row: MemberPeriod) => row.fixedRateBp },
      { id: "free", label: t("report.discretionary"), look: "rate" as const, value: (row: MemberPeriod) => row.discretionaryRateBp },
      { id: "investment", label: t("member.investment"), look: "rate" as const, value: (row: MemberPeriod) => row.investmentRateBp },
    ] : []),
    ...categoryFigures(rows, locale),
  ];
}
