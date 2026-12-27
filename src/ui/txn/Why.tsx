import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { ExplainView, LedgerActions } from "../../api/ledger.ts";
import type { RunActions } from "../../api/reclassify.ts";
import type { ExplainTrace } from "../../domain/explain.ts";
import { guessName } from "../../domain/guesses.ts";
import { codeLabel } from "../../domain/review.ts";
import type { TxnCatalog, TxnDetail } from "../../domain/txnRead.ts";
import { holdProposal } from "../../domain/workbench.ts";
import { Button } from "../kit/Button.tsx";
import { openLink } from "../kit/links.ts";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { useSubcategories } from "../useSubcategories.ts";
import { Reapply } from "./Reapply.tsx";

const WHY = "txn-explain";
const ERROR = "txn-explain-error";
const RETRY = "txn-explain-retry";
const PREFILL_ERROR = "txn-explain-prefill";
const CREATE = "txn-create-rule";
const NEW_RULE = "/rules/new";

const STEPS = {
  linker: "txn.step_linker",
  rule: "txn.step_rule",
  history: "txn.step_history",
  model: "txn.step_model",
  manual: "txn.step_manual",
  inherited: "txn.step_linker",
  template: "txn.step_template",
  legacy: "txn.step_legacy",
  none: "txn.step_none",
} as const;

function isStep(value: string): value is keyof typeof STEPS {
  return Object.hasOwn(STEPS, value);
}

/** Why the line has its labels, and a rule that starts from it. */
export function Why({ line, catalog, actions, runs, onNavigate }: {
  readonly line: TxnDetail;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly runs: RunActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { id } = line;
  const why = useLoad(useCallback(() => actions.explain(id), [actions, id]));
  const prefill = useAction(id);
  const create = () => {
    prefill.run(() => actions.prefill(id), ({ draft }) => {
      holdProposal(draft);
      onNavigate(NEW_RULE);
    });
  };
  return (
    <>
      <h3>{t("txn.why")}</h3>
      <div className="why" data-testid={WHY}>
        {why.value === null && why.failure === null ? <p role="status">{t("txn.explain_loading")}</p> : null}
        <Alert testId={ERROR} retryTestId={RETRY} failure={why.failure} onRetry={why.reload} />
        {why.value === null ? null : <Trace line={line} why={why.value} catalog={catalog} actions={actions} runs={runs} onNavigate={onNavigate} />}
        <Alert testId={PREFILL_ERROR} failure={prefill.failure} />
        <div className="actions"><Button testId={CREATE} busy={prefill.busy} onClick={create}>{t("txn.create_rule")}</Button></div>
      </div>
    </>
  );
}

function Trace({ line, why, catalog, actions, runs, onNavigate }: {
  readonly line: TxnDetail;
  readonly why: ExplainView;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly runs: RunActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const { trace } = why;
  const fromRule = line.allocations.some((part) => part.source === "rule");
  return (
    <>
      <p data-testid="txn-explain-step">{t(STEPS[isStep(trace.step) ? trace.step : "none"])}</p>
      <Rules trace={trace} onNavigate={onNavigate} />
      {trace.historyCount === null || trace.historyShare === null ? null : (
        <p data-testid="txn-explain-history">{t("txn.past", { total: trace.historyCount, share: trace.historyShare })}</p>
      )}
      <Guesses trace={trace} catalog={catalog} actions={actions} />
      {trace.inactive.map((rule) => <p key={rule.id}>{rule.archived ? t("txn.archived", { name: rule.name }) : t("txn.inactive", { name: rule.name })}</p>)}
      {trace.stale ? <Stale trace={trace} catalog={catalog} runs={runs} onNavigate={onNavigate} /> : null}
      {why.override && fromRule ? <p data-testid="txn-explain-override">{t("txn.override")}</p> : null}
    </>
  );
}

/** The rule is not the one that gave the labels any more. */
function Stale({ trace: { today }, catalog, runs, onNavigate }: {
  readonly trace: ExplainTrace;
  readonly catalog: TxnCatalog;
  readonly runs: RunActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const labels = today === null ? "" : [
    ...(today.scopeCode === null ? [] : [codeLabel(catalog.scopes, today.scopeCode, locale)]),
    codeLabel(catalog.categories, today.categoryCode, locale),
  ].join(" · ");
  return (
    <>
      <p data-testid="txn-explain-stale">{t("txn.stale")}</p>
      {labels === "" ? null : <p>{t("txn.today", { labels })}</p>}
      <div className="actions"><Reapply catalog={catalog} runs={runs} onNavigate={onNavigate} /></div>
    </>
  );
}

/** The rule that decided, and the ones that added a tag. The engine names none of them. */
function Rules({ trace, onNavigate }: { readonly trace: ExplainTrace; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  if (trace.ruleId === null) {
    return null;
  }
  return (
    <p className="why-links">
      <a href={ruleHref(trace.ruleId)} onClick={openLink(onNavigate)}>{t("txn.open_rule", { version: trace.version ?? 0 })}</a>
      {trace.tagRuleIds.map((id, index) => (
        <a key={id} href={ruleHref(id)} onClick={openLink(onNavigate)}>{t("txn.open_tag_rule", { index: index + 1 })}</a>
      ))}
    </p>
  );
}

function ruleHref(id: string): string {
  return `/rules/${id}`;
}

/** What the model found most likely. */
function Guesses({ trace, catalog, actions }: { readonly trace: ExplainTrace; readonly catalog: TxnCatalog; readonly actions: LedgerActions }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const detailed = trace.labels.filter((guess) => guess.subcategoryCode !== null).map((guess) => guess.categoryCode);
  const { rows } = useSubcategories(actions, catalog.categories.filter((choice) => detailed.includes(choice.code)).map((choice) => choice.id));
  const words = [
    ...trace.scopes.map((rank) => `${codeLabel(catalog.scopes, rank.code, locale)} ${String(rank.percent)}%`),
    ...trace.labels.map((rank) => `${guessName(rank, catalog.categories, rows, locale)} ${String(rank.percent)}%`),
  ];
  return words.length === 0 ? null : <p data-testid="txn-explain-model">{t("txn.guesses", { labels: words.join(", ") })}</p>;
}
