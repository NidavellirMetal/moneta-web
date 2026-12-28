import type { Client } from "openapi-fetch";

import { accountActions } from "../api/accounts.ts";
import { dashboardActions } from "../api/dashboard.ts";
import { extraActions } from "../api/extra.ts";
import { householdActions } from "../api/household.ts";
import { importActions } from "../api/imports.ts";
import { ledgerActions } from "../api/ledger.ts";
import { runActions } from "../api/reclassify.ts";
import { reportActions } from "../api/reports.ts";
import { reviewActions } from "../api/review.ts";
import { nameActions } from "../api/ruleCatalog.ts";
import { editorActions } from "../api/ruleEditor.ts";
import { rulesActions } from "../api/rules.ts";
import { settingsActions } from "../api/settings.ts";
import { statementActions } from "../api/statements.ts";
import { taxonomyActions } from "../api/taxonomy.ts";
import { benchActions } from "../api/workbench.ts";
import type { paths } from "../generated/schema.ts";

/** The engine calls of every page. Build once for each client. */
export function pageActions(api: Client<paths>) {
  return {
    accounts: accountActions(api),
    dashboard: dashboardActions(api),
    extra: extraActions(api),
    household: householdActions(api),
    importing: importActions(api),
    ledger: ledgerActions(api),
    reports: reportActions(api),
    statements: statementActions(api),
    reviewing: reviewActions(api),
    rules: { ...rulesActions(api), ...nameActions(api) },
    editor: editorActions(api),
    runs: runActions(api),
    bench: benchActions(api),
    settings: settingsActions(api),
    taxonomy: taxonomyActions(api),
  };
}

export type PageActions = ReturnType<typeof pageActions>;
