import { useTranslation } from "react-i18next";

import type { ReportActions } from "../../api/reports.ts";
import { REPORT_TABS, reportHref, reportQuery } from "../../domain/reports.ts";
import { MonthPicker } from "../kit/MonthPicker.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { Annual } from "./Annual.tsx";
import { People } from "./People.tsx";
import { Tags } from "./Tags.tsx";
import { Trends } from "./Trends.tsx";

const TABS = "reports-tabs";
const YEAR = "reports-year";

const TAB_KEY = {
  annual: "reports.annual",
  trends: "reports.trends",
  tags: "reports.tags",
  people: "reports.people",
} as const;

const VIEWS = { annual: Annual, trends: Trends, tags: Tags, people: People } as const;

/** What was spent, seen in four ways. Nothing here registers a line. */
export function ReportsScreen({ path, actions, onNavigate, now = new Date() }: {
  readonly path: string;
  readonly actions: ReportActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const query = reportQuery(path, now);
  const View = VIEWS[query.tab];
  return (
    <>
      <Tabs
        label={t("reports.pages")}
        items={REPORT_TABS.map((tab) => ({ id: tab, label: t(TAB_KEY[tab]), href: reportHref({ ...query, tab }) }))}
        current={query.tab}
        testId={TABS}
        onNavigate={onNavigate}
      />
      {query.tab === "annual" ? null : (
        <MonthPicker value={query.year} latest={String(now.getFullYear())} href={(year) => reportHref({ ...query, year })} testId={YEAR} onNavigate={onNavigate} />
      )}
      <View query={query} actions={actions} now={now} onNavigate={onNavigate} />
    </>
  );
}
