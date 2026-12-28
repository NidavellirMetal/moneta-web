import { useTranslation } from "react-i18next";

import { householdWindow, REPORT_GROUPS, type ReportWindow } from "../../domain/household.ts";
import { MonthPicker } from "../kit/MonthPicker.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";

/** The year of a household page, and how its lines are added up. */
export function PeriodBar({ prefix, window, latest, href, onNavigate }: {
  readonly prefix: string;
  readonly window: ReportWindow;
  /** The current year. */
  readonly latest: string;
  readonly href: (window: ReportWindow) => string;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const year = window.to.slice(0, 4);
  const names = { month: t("report.month"), semester: t("report.semester"), year: t("report.year") };
  return (
    <div className="filter-fields">
      <MonthPicker value={year} latest={latest} href={(next) => href(householdWindow(next, window.group))} testId={`${prefix}-year`} onNavigate={onNavigate} />
      <ToggleGroup
        label={t("report.grouping")}
        items={REPORT_GROUPS.map((id) => ({ id, label: names[id] }))}
        value={window.group}
        testId={`${prefix}-group`}
        onChange={(group) => { onNavigate(href(householdWindow(year, group))); }}
      />
    </div>
  );
}
