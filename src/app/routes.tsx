import type { ReactElement } from "react";

import type { PageKey, PageLink } from "../domain/commands.ts";
import type { Locale } from "../domain/format.ts";
import { AccountsScreen } from "../ui/accounts/AccountsScreen.tsx";
import { CashbackScreen } from "../ui/CashbackScreen.tsx";
import { CashScreen } from "../ui/CashScreen.tsx";
import { DashboardScreen } from "../ui/DashboardScreen.tsx";
import { ImportScreen } from "../ui/import/ImportScreen.tsx";
import { JointScreen } from "../ui/JointScreen.tsx";
import { MemberScreen } from "../ui/MemberScreen.tsx";
import { ReportsScreen } from "../ui/reports/ReportsScreen.tsx";
import { ReviewScreen } from "../ui/review/ReviewScreen.tsx";
import { Editor } from "../ui/rules/Editor.tsx";
import { History } from "../ui/rules/History.tsx";
import { RulesScreen } from "../ui/rules/RulesScreen.tsx";
import { RunScreen } from "../ui/rules/RunScreen.tsx";
import { StatementsScreen } from "../ui/statements/StatementsScreen.tsx";
import { SettingsScreen } from "../ui/settings/SettingsScreen.tsx";
import { TaxonomyScreen } from "../ui/taxonomy/TaxonomyScreen.tsx";
import { TemplatesScreen } from "../ui/TemplatesScreen.tsx";
import { TxnScreen } from "../ui/txn/TxnScreen.tsx";
import { replace } from "./location.ts";
import type { PageActions } from "./pageActions.ts";
import { expireSession } from "./session.ts";

/** The navigation headings, in order. */
export const GROUPS = [
  { id: "daily", labelKey: "nav.group_daily" },
  { id: "household", labelKey: "nav.group_household" },
  { id: "analysis", labelKey: "nav.group_analysis" },
  { id: "setup", labelKey: "nav.group_setup" },
] as const;

type Group = (typeof GROUPS)[number]["id"];

export type TitleKey =
  | PageKey
  | "page.unknown"
  | "import.history"
  | "import.profiles"
  | "title.transaction"
  | "title.member"
  | "title.template"
  | "title.rule"
  | "title.run"
  | "title.report_tags"
  | "title.statement"
  | "tax.tags"
  | "tax.legacy"
  | "set.inputs"
  | "set.classifier"
  | "accounts.members"
  | "accounts.shares"
  | "reports.trends"
  | "reports.people"
  | "rule.new"
  | "bench.suggestions"
  | "bench.diagnostics"
  | "bench.runs"
  | "bench.merchants"
  | "bench.exchange"
  | "bench.history";

/** What a page is rendered with. */
interface PageContext {
  readonly path: string;
  /** The id of the signed-in person. */
  readonly me: string;
  readonly actions: PageActions;
  readonly onNavigate: (path: string) => void;
  readonly onLocale: (locale: Locale) => void;
}

export interface Route {
  /** A segment that starts with `:` matches any one segment. */
  readonly path: string;
  readonly group: Group;
  /** The page heading, and the navigation label. */
  readonly labelKey: PageKey;
  /** The document title. */
  readonly titleKey: TitleKey;
  /** Set on the pages the navigation and the palette list. */
  readonly testId?: string;
  /** The page that this address continues or opens something over. That page moves the focus itself. */
  readonly within?: string;
  readonly render: (page: PageContext) => ReactElement;
}

type Shared = Pick<Route, "group" | "labelKey" | "render">;

const DASHBOARD: Shared = {
  group: "daily",
  labelKey: "nav.dashboard",
  render: (page) => <DashboardScreen path={page.path} actions={page.actions.dashboard} onNavigate={page.onNavigate} />,
};
const TRANSACTIONS: Shared = {
  group: "daily",
  labelKey: "nav.transactions",
  render: (page) => <TxnScreen path={page.path} actions={page.actions.ledger} runs={page.actions.runs} me={page.me} onNavigate={page.onNavigate} />,
};
const REVIEW: Shared = {
  group: "daily",
  labelKey: "nav.review",
  render: (page) => <ReviewScreen path={page.path} actions={page.actions.reviewing} onNavigate={page.onNavigate} />,
};
const IMPORT: Shared = {
  group: "daily",
  labelKey: "nav.import",
  render: (page) => <ImportScreen path={page.path} actions={page.actions.importing} onNavigate={page.onNavigate} />,
};
const JOINT: Shared = {
  group: "household",
  labelKey: "nav.joint",
  render: (page) => <JointScreen path={page.path} actions={page.actions.household} onNavigate={page.onNavigate} />,
};
const PERSONAL: Shared = {
  group: "household",
  labelKey: "nav.personal",
  render: (page) => <MemberScreen path={page.path} actions={page.actions.household} onNavigate={page.onNavigate} onReplace={replace} />,
};
const CASH: Shared = {
  group: "household",
  labelKey: "nav.cash",
  render: (page) => <CashScreen path={page.path} actions={page.actions.extra} onNavigate={page.onNavigate} />,
};
const REPORTS: Shared = {
  group: "analysis",
  labelKey: "nav.reports",
  render: (page) => <ReportsScreen path={page.path} actions={page.actions.reports} onNavigate={page.onNavigate} />,
};
const CASHBACK: Shared = {
  group: "analysis",
  labelKey: "nav.cashback",
  render: (page) => <CashbackScreen path={page.path} actions={page.actions.extra} onNavigate={page.onNavigate} />,
};
const STATEMENTS: Shared = {
  group: "analysis",
  labelKey: "nav.statements",
  render: (page) => <StatementsScreen path={page.path} actions={page.actions.statements} onNavigate={page.onNavigate} />,
};
const RULES: Shared = {
  group: "setup",
  labelKey: "nav.rules",
  render: (page) => <RulesScreen path={page.path} actions={page.actions.rules} bench={page.actions.bench} runs={page.actions.runs} onNavigate={page.onNavigate} />,
};
const EDITOR: Shared = {
  ...RULES,
  render: (page) => <Editor path={page.path} actions={page.actions.editor} onNavigate={page.onNavigate} />,
};
const CATEGORIES: Shared = {
  group: "setup",
  labelKey: "nav.categories",
  render: (page) => <TaxonomyScreen path={page.path} actions={page.actions.taxonomy} onNavigate={page.onNavigate} />,
};
const ACCOUNTS: Shared = {
  group: "setup",
  labelKey: "nav.accounts",
  render: (page) => <AccountsScreen path={page.path} actions={page.actions.accounts} onNavigate={page.onNavigate} />,
};
const TEMPLATES: Shared = {
  group: "setup",
  labelKey: "nav.templates",
  render: (page) => <TemplatesScreen path={page.path} actions={page.actions.ledger} onNavigate={page.onNavigate} />,
};
const SETTINGS: Shared = {
  group: "setup",
  labelKey: "nav.settings",
  render: (page) => <SettingsScreen path={page.path} actions={page.actions.settings} onNavigate={page.onNavigate} onLocale={page.onLocale} onEnded={expireSession} />,
};

/**
 * Every page, in navigation order. The first match wins, so a fixed path comes
 * before a `:` path of the same shape.
 */
export const ROUTES: readonly Route[] = [
  { ...DASHBOARD, path: "/dashboard", titleKey: "nav.dashboard", testId: "nav-dashboard" },
  { ...TRANSACTIONS, path: "/transactions", titleKey: "nav.transactions", testId: "nav-transactions" },
  { ...TRANSACTIONS, path: "/transactions/:id", titleKey: "title.transaction", within: "/transactions" },
  { ...REVIEW, path: "/review", titleKey: "nav.review", testId: "nav-review" },
  { ...IMPORT, path: "/import", titleKey: "nav.import", testId: "nav-import" },
  { ...IMPORT, path: "/import/history", titleKey: "import.history" },
  { ...IMPORT, path: "/import/profiles", titleKey: "import.profiles" },
  { ...JOINT, path: "/joint", titleKey: "nav.joint", testId: "nav-joint" },
  { ...PERSONAL, path: "/members", titleKey: "nav.personal", testId: "nav-personal" },
  { ...PERSONAL, path: "/members/:id", titleKey: "title.member" },
  { ...CASH, path: "/cash", titleKey: "nav.cash", testId: "nav-cash" },
  { ...REPORTS, path: "/reports/annual", titleKey: "nav.reports", testId: "nav-reports" },
  { ...REPORTS, path: "/reports/trends", titleKey: "reports.trends" },
  { ...REPORTS, path: "/reports/tags", titleKey: "title.report_tags" },
  { ...REPORTS, path: "/reports/people", titleKey: "reports.people" },
  { ...CASHBACK, path: "/cashback", titleKey: "nav.cashback", testId: "nav-cashback" },
  { ...STATEMENTS, path: "/statements", titleKey: "nav.statements", testId: "nav-statements" },
  { ...STATEMENTS, path: "/statements/:id", titleKey: "title.statement" },
  { ...RULES, path: "/rules", titleKey: "nav.rules", testId: "nav-rules" },
  { ...EDITOR, path: "/rules/new", titleKey: "rule.new" },
  { ...RULES, path: "/rules/suggestions", titleKey: "bench.suggestions" },
  { ...RULES, path: "/rules/diagnostics", titleKey: "bench.diagnostics" },
  { ...RULES, path: "/rules/runs", titleKey: "bench.runs" },
  { ...RULES, path: "/rules/merchants", titleKey: "bench.merchants" },
  { ...RULES, path: "/rules/exchange", titleKey: "bench.exchange" },
  {
    ...RULES,
    path: "/rules/runs/:id",
    titleKey: "title.run",
    render: (page) => <RunScreen path={page.path} actions={page.actions.runs} names={page.actions.rules} onNavigate={page.onNavigate} />,
  },
  {
    ...RULES,
    path: "/rules/:id/history",
    titleKey: "bench.history",
    render: (page) => <History path={page.path} actions={page.actions.bench} names={page.actions.rules} onNavigate={page.onNavigate} />,
  },
  /* A rule that was just created stays in its form, so the focus stays in the field. */
  { ...EDITOR, path: "/rules/:id", titleKey: "title.rule", within: "/rules/new" },
  { ...CATEGORIES, path: "/categories", titleKey: "nav.categories", testId: "nav-categories" },
  { ...CATEGORIES, path: "/categories/tags", titleKey: "tax.tags" },
  { ...CATEGORIES, path: "/categories/legacy", titleKey: "tax.legacy" },
  { ...ACCOUNTS, path: "/accounts", titleKey: "nav.accounts", testId: "nav-accounts" },
  { ...ACCOUNTS, path: "/accounts/members", titleKey: "accounts.members" },
  { ...ACCOUNTS, path: "/accounts/shares", titleKey: "accounts.shares" },
  { ...TEMPLATES, path: "/templates", titleKey: "nav.templates", testId: "nav-templates" },
  { ...TEMPLATES, path: "/templates/:id", titleKey: "title.template" },
  { ...SETTINGS, path: "/settings/profile", titleKey: "nav.settings", testId: "nav-settings" },
  { ...SETTINGS, path: "/settings/inputs", titleKey: "set.inputs" },
  { ...SETTINGS, path: "/settings/classifier", titleKey: "set.classifier" },
];

/** The pages the navigation and the command palette list. */
export const NAVIGATION: readonly (PageLink & { readonly group: Group })[] = ROUTES.flatMap((route) =>
  route.testId === undefined ? [] : [{ href: route.path, group: route.group, labelKey: route.labelKey, testId: route.testId }],
);

function matches(pattern: string, path: string): boolean {
  const wanted = pattern.split("/");
  const given = path.split("/");
  return wanted.length === given.length
    && wanted.every((part, index) => part.startsWith(":") ? given[index] !== "" : part === given[index]);
}

/** The route of a path, whatever its query, or null when there is no such page. */
export function routeFor(path: string): Route | null {
  const bare = path.split("?")[0] ?? path;
  return ROUTES.find((route) => matches(route.path, bare)) ?? null;
}

/** The heading of a path. */
export function pageLabel(path: string): PageKey | "page.unknown" {
  return routeFor(path)?.labelKey ?? "page.unknown";
}

/** The document title of a path. */
export function titleKey(path: string): TitleKey {
  return routeFor(path)?.titleKey ?? "page.unknown";
}
