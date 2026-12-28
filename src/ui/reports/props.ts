import type { ReportActions } from "../../api/reports.ts";
import type { ReportQuery } from "../../domain/reports.ts";

/** What each tab of the reports page gets. */
export interface ReportProps {
  readonly query: ReportQuery;
  readonly actions: ReportActions;
  readonly now: Date;
  readonly onNavigate: (path: string) => void;
}
