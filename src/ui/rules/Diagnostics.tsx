import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import type { RuleList, RulesActions } from "../../api/rules.ts";
import type { BenchActions } from "../../api/workbench.ts";
import { codeLabel } from "../../domain/review.ts";
import { EVERY_RULE, LINTS } from "../../domain/rules.ts";
import { grouped, type Finding } from "../../domain/workbench.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { openLink } from "../kit/links.ts";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad, type Load } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { useJob, type JobPhase } from "../useJob.ts";
import { lintName } from "./Filters.tsx";
import type { Findings } from "./look.ts";

const PREFIX = "findings";
const RUN = "findings-run";
const JOB = "findings-job";
const JOB_ERROR = "findings-job-error";
const EMPTY = "findings-empty";
const OLD = "findings-old";
const PARTIAL = "findings-partial";

const FIX = {
  unreachable: "bench.fix_unreachable",
  conflict: "bench.fix_conflict",
  never_matched: "bench.fix_never_matched",
  high_override: "bench.fix_high_override",
  stale_reference: "bench.fix_stale_reference",
  broad_match: "bench.fix_broad_match",
} as const;

/** What the last check of the rules found, and the button that checks them now. */
export function Diagnostics({ load, actions, rules, catalog, onNavigate }: {
  readonly load: Load<Findings>;
  readonly actions: BenchActions;
  readonly rules: RulesActions & NameActions;
  readonly catalog: RuleCatalog;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const list = useLoad(useCallback(() => rules.list(EVERY_RULE), [rules]));
  const failure = load.failure ?? list.failure;
  const reload = () => { load.reload(); list.reload(); };
  if (load.value === null || list.value === null) {
    return <Waiting prefix={PREFIX} what={t("bench.what_findings")} failure={failure} onRetry={reload} />;
  }
  const { items, complete } = load.value;
  return (
    <div className="stack">
      <Reloaded prefix={PREFIX} what={t("bench.what_findings")} load={{ failure, reload }} />
      <Check actions={actions} old={isOld(items, list.value)} onDone={reload} />
      {complete ? null : <p data-testid={PARTIAL}>{t("bench.partial", { count: items.length })}</p>}
      {items.length === 0 ? <EmptyState testId={EMPTY} text={t("bench.no_findings")} /> : null}
      {grouped(items).map((group) => (
        <Problem key={group.code} code={group.code} items={group.items} list={list.value} catalog={catalog} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

/** The rules changed after the check, so what it found can be gone. */
function isOld(items: readonly Finding[], list: RuleList | null): boolean {
  return list !== null && items.some((item) => item.rulesetVersion < list.version);
}

function Check({ actions, old, onDone }: { readonly actions: BenchActions; readonly old: boolean; readonly onDone: () => void }) {
  const { t } = useTranslation();
  const asking = useAction();
  const job = useJob(actions, onDone);
  const texts: Readonly<Record<JobPhase, string | null>> = {
    idle: null,
    waiting: t("bench.checking"),
    late: t("bench.check_late"),
    done: t("bench.checked"),
    dead: null,
  };
  return (
    <>
      <p>{t("bench.check_text")}</p>
      <div className="actions">
        <Button testId={RUN} busy={asking.busy || job.phase === "waiting"} onClick={() => { asking.run(actions.lint, ({ jobId }) => { job.follow(jobId); }); }}>{t("bench.run")}</Button>
      </div>
      <Notice tone={job.phase === "done" ? "ok" : "info"} testId={JOB} action={job.phase === "late" ? <Button onClick={job.again}>{t("bench.check_again")}</Button> : null}>
        {texts[job.phase]}
      </Notice>
      <Notice tone="error" testId={JOB_ERROR}>{job.phase === "dead" ? t("bench.check_failed") : null}</Notice>
      <Alert failure={asking.failure} />
      <Notice tone="info" testId={OLD}>{old && job.phase !== "waiting" ? t("bench.check_old") : null}</Notice>
    </>
  );
}

function Problem({ code, items, list, catalog, onNavigate }: {
  readonly code: string;
  readonly items: readonly Finding[];
  readonly list: RuleList | null;
  readonly catalog: RuleCatalog;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const known = LINTS.find((lint) => lint === code);
  const nameOf = (id: string) => list?.items.find((rule) => rule.id === id)?.name;
  return (
    <Card title={lintName(t, code)} testId={`${PREFIX}-${code}`}>
      {known === undefined ? null : <p>{t(FIX[known])}</p>}
      <ul className="act-list">
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <p><a href={`/rules/${item.ruleId}`} onClick={openLink(onNavigate)}>{nameOf(item.ruleId) ?? t("bench.finding")}</a></p>
              <Refs item={item} nameOf={nameOf} catalog={catalog} onNavigate={onNavigate} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** What a problem points at: another rule, the labels that people chose, or labels that are not in use. */
function Refs({ item, nameOf, catalog, onNavigate }: {
  readonly item: Finding;
  readonly nameOf: (id: string) => string | undefined;
  readonly catalog: RuleCatalog;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (item.refs.length === 0) {
    return null;
  }
  const label = (ref: string) => {
    const [scope = "", category = "", ...rest] = ref.split("/");
    return [codeLabel(catalog.scopes, scope, locale), codeLabel(catalog.categories, category, locale), ...rest].filter((part) => part !== "").join(" › ");
  };
  if (item.code === "high_override") {
    return <p className="muted">{t("bench.chosen", { labels: item.refs.map((ref) => ref.split("|").map(label).join(" + ")).join("; ") })}</p>;
  }
  if (item.code === "stale_reference") {
    const named = [...catalog.categories, ...catalog.scopes];
    const names = item.refs.map((ref) => catalog.templates.find((row) => row.id === ref)?.name ?? codeLabel(named, ref, locale));
    return <p className="muted">{t("bench.gone", { names: names.join(", ") })}</p>;
  }
  return (
    <p className="muted">
      {t("bench.other_rules")}{" "}
      {item.refs.map((ref) => <a key={ref} href={`/rules/${ref}`} onClick={openLink(onNavigate)}>{nameOf(ref) ?? t("bench.finding")}</a>)}
    </p>
  );
}
