import type { Client } from "openapi-fetch";

import { readDashboard, type Dashboard } from "../domain/dashboard.ts";
import { readCategories, type TaxCategory } from "../domain/taxonomy.ts";
import { dataOf, firstFailure, outcome, unreadable, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

/** What the dashboard asks the engine to do. It does not register a line. */
export interface DashboardActions {
  readonly load: (month: string) => Promise<DashboardBundle | Failure>;
}

/** One month, and the categories for the colours and the links of the bars. */
export interface DashboardBundle {
  readonly dashboard: Dashboard;
  readonly categories: readonly TaxCategory[];
}

/** Engine calls for the dashboard. */
export function dashboardActions(api: Client<paths>): DashboardActions {
  return { load: (month) => loadDashboard(api, month) };
}

/** Read one month. Pending rows stay out of the totals. */
export async function loadDashboard(api: Client<paths>, month: string): Promise<DashboardBundle | Failure> {
  const report = await outcome(api.GET("/api/v1/reports/dashboard", { params: { query: { month } } }));
  const categories = await outcome(api.GET("/api/v1/categories", { params: { query: { limit: 200 } } }));
  const failed = firstFailure(report, categories);
  if (failed !== null) {
    return failed;
  }
  const dashboard = readDashboard(dataOf(report));
  const catalog = readCategories(dataOf(categories));
  return dashboard === null || catalog === null ? unreadable() : { dashboard, categories: catalog };
}
