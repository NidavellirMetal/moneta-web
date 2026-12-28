import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import type { RulesActions } from "../../api/rules.ts";
import type { BenchActions } from "../../api/workbench.ts";
import { isoDate } from "../../domain/extra.ts";
import { bySnooze, RULE_TAB_HREF, RULE_TABS, ruleTab, type RuleTab } from "../../domain/workbench.ts";
import { Tabs } from "../kit/Tabs.tsx";
import { useLoad, type Load } from "../remote.ts";
import { Waiting } from "../Remote.tsx";
import { Diagnostics } from "./Diagnostics.tsx";
import { Exchange } from "./Exchange.tsx";
import { List } from "./List.tsx";
import type { Findings, Suggested } from "./look.ts";
import { Merchants } from "./Merchants.tsx";
import { Runs } from "./Runs.tsx";
import { SuggestionList } from "./Suggestions.tsx";

const RULES = "rules";
const TABS = "rules-tabs";

interface RulesProps {
  readonly path: string;
  readonly actions: RulesActions & NameActions;
  readonly bench: BenchActions;
  readonly runs: RunActions;
  /** The clock of the page, for the suggestions that were put off. */
  readonly now?: Date | undefined;
  readonly onNavigate: (path: string) => void;
}

/** The rules and what belongs to them. Nothing here confirms a line. */
export function RulesScreen(props: RulesProps) {
  const { path, bench, now, onNavigate } = props;
  const { t } = useTranslation();
  const tab = ruleTab(path);
  const today = isoDate(now ?? new Date());
  const suggestions = useLoad(bench.suggestions);
  const findings = useLoad(bench.findings);
  const counts = countsOf(suggestions, findings, today);
  const labels: Readonly<Record<RuleTab, string>> = {
    list: t("nav.rules"),
    suggestions: t("bench.suggestions"),
    diagnostics: t("bench.diagnostics"),
    runs: t("bench.runs"),
    merchants: t("bench.merchants"),
    exchange: t("bench.exchange"),
  };
  return (
    <>
      <Tabs
        label={t("bench.tabs")}
        testId={TABS}
        current={tab}
        items={RULE_TABS.map((id) => ({ id, label: labels[id], href: RULE_TAB_HREF[id], count: counts[id] }))}
        onNavigate={onNavigate}
      />
      <Part {...props} tab={tab} today={today} suggestions={suggestions} findings={findings} />
    </>
  );
}

/** What waits for a person. The engine gives no count for the other parts. */
function countsOf(suggestions: Load<Suggested>, findings: Load<Findings>, today: string): Partial<Record<RuleTab, number>> {
  return {
    suggestions: suggestions.value === null ? 0 : bySnooze(suggestions.value.items, today).open.length,
    diagnostics: findings.value === null ? 0 : findings.value.items.length,
  };
}

function Part({ tab, today, suggestions, findings, ...props }: RulesProps & {
  readonly tab: RuleTab;
  readonly today: string;
  readonly suggestions: Load<Suggested>;
  readonly findings: Load<Findings>;
}) {
  switch (tab) {
    case "suggestions":
      return <SuggestionList load={suggestions} today={today} actions={props.bench} onNavigate={props.onNavigate} />;
    case "merchants":
      return <Merchants actions={props.bench} />;
    case "exchange":
      return <Exchange actions={props.bench} />;
    default:
      return <Named {...props} tab={tab} findings={findings} />;
  }
}

/** The parts that name labels, accounts, and groups. */
function Named({ tab, path, actions, bench, runs, findings, onNavigate }: RulesProps & {
  readonly tab: "diagnostics" | "list" | "runs";
  readonly findings: Load<Findings>;
}) {
  const { t } = useTranslation();
  const names = useLoad(useCallback(() => actions.catalog(), [actions]));
  const catalog: RuleCatalog | null = names.value;
  if (catalog === null) {
    return <Waiting prefix={RULES} what={t("rule.what")} failure={names.failure} onRetry={names.reload} />;
  }
  if (tab === "diagnostics") {
    return <Diagnostics load={findings} actions={bench} rules={actions} catalog={catalog} onNavigate={onNavigate} />;
  }
  if (tab === "runs") {
    return <Runs runs={runs} rules={actions} catalog={catalog} onNavigate={onNavigate} />;
  }
  return <List path={path} actions={actions} runs={runs} catalog={catalog} onGroups={names.reload} onNavigate={onNavigate} />;
}

