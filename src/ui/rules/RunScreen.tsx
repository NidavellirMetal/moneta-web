import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { isFailure } from "../../api/outcome.ts";
import type { LedgerActions } from "../../api/ledger.ts";
import type { RunActions, RunPage } from "../../api/reclassify.ts";
import { formatDay } from "../../domain/format.ts";
import { labelRows, runId, scopeRows, windowOf, windowReady, type RunWindow } from "../../domain/reclassify.ts";
import { RULE_TAB_HREF } from "../../domain/workbench.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { useJob } from "../useJob.ts";
import { useSubcategories } from "../useSubcategories.ts";
import { RunApply } from "./RunApply.tsx";
import { RunDiff } from "./RunDiff.tsx";
import { canApply, statusLook } from "./runStatus.ts";

const RUN = "run";
const BACK = "run-back";
const FACTS = "run-facts";
const LABELS = "run-labels";
const SCOPES = "run-scopes";
const APPLYING = "run-applying";
const DONE = "run-done";

interface RunProps {
  readonly path: string;
  readonly actions: RunActions;
  readonly names: Pick<LedgerActions, "subcategories">;
  readonly onNavigate: (path: string) => void;
}

/** A stored preview. Applying it changes registered lines. It does not register an import. */
export function RunScreen(props: RunProps) {
  const { path, actions, onNavigate } = props;
  const { t } = useTranslation();
  const id = runId(path) ?? "";
  const loaded = useLoad(useCallback(() => actions.load(id), [actions, id]));
  const what = t("run.what_run");
  return (
    <>
      <div className="actions"><ButtonLink href={RULE_TAB_HREF.runs} testId={BACK} onNavigate={onNavigate}>{t("run.back")}</ButtonLink></div>
      {loaded.value === null
        ? <Waiting prefix={RUN} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <div className="stack">
            <Reloaded prefix={RUN} what={what} load={loaded} />
            <Run key={id} {...props} page={loaded.value} window={windowOf(path)} onReload={loaded.reload} />
          </div>
        )}
    </>
  );
}

export interface PageProps extends RunProps {
  readonly page: RunPage;
  /** The period in the address. It is empty on a page that was opened from the list. */
  readonly window: RunWindow;
  readonly onReload: () => void;
}

/** What the person accepts: every label change, and each scope change on its own. */
export interface Accepted {
  readonly labels: boolean;
  readonly ticks: readonly string[];
}

function Run(props: PageProps) {
  const { page, window, actions, names, onReload, onNavigate } = props;
  const { t } = useTranslation();
  const [accepted, setAccepted] = useState<Accepted>({ labels: false, ticks: [] });
  const [done, setDone] = useState<string | null>(null);
  const parts = page.rows.flatMap((row) => [...row.before, ...row.after]);
  const used = parts.filter((part) => part.subcategory !== "").map((part) => part.category);
  const wanted = page.catalog.categories.filter((row) => used.includes(row.code)).map((row) => row.id);
  const shown = { catalog: page.catalog, subcategories: useSubcategories(names, wanted).rows };
  const labels = labelRows(page.rows);
  const scopes = scopeRows(page.rows);
  const able = canApply(page.run.status);
  return (
    <>
      <Facts page={page} window={window} />
      {page.run.status === "applying" ? <Applying id={page.run.id} actions={actions} onDone={onReload} /> : null}
      <Notice tone="ok" testId={DONE}>{done}</Notice>
      {labels.length === 0 ? null : (
        <Card title={t("run.label_section", { count: labels.length })}>
          {able ? (
            <label>
              <input type="checkbox" data-testid={LABELS} checked={accepted.labels} onChange={(event) => { setAccepted({ ...accepted, labels: event.target.checked }); }} />
              <span>{t("run.accept_all")}</span>
            </label>
          ) : null}
          <RunDiff label={t("run.label_section", { count: labels.length })} rows={labels} names={shown} onNavigate={onNavigate} />
        </Card>
      )}
      {scopes.length === 0 ? null : (
        <Card title={t("run.scope_section", { count: scopes.length })} testId={SCOPES}>
          <p>{t("run.scope_text")}</p>
          <RunDiff
            label={t("run.scope_section", { count: scopes.length })}
            rows={scopes}
            names={shown}
            ticks={accepted.ticks}
            onTick={able ? (id) => { setAccepted({ ...accepted, ticks: toggle(accepted.ticks, id) }); } : undefined}
            onNavigate={onNavigate}
          />
        </Card>
      )}
      <RunApply {...props} accepted={accepted} onDone={setDone} />
    </>
  );
}

function Facts({ page, window }: { readonly page: RunPage; readonly window: RunWindow }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { run, ruleName } = page;
  const look = statusLook(run.status);
  const figures = [
    { id: "would", label: t("run.would_change"), count: run.wouldChange },
    { id: "scopes", label: t("run.scope_changes"), count: run.scopeChanges },
    { id: "same", label: t("run.unchanged"), count: run.unchanged },
    { id: "manual", label: t("run.skipped_manual"), count: run.skippedManual },
    { id: "linked", label: t("run.skipped_linked"), count: run.skippedLinked },
    ...(run.skippedModified === 0 ? [] : [{ id: "modified", label: t("run.skipped_modified"), count: run.skippedModified }]),
  ];
  const title = run.ruleId === null ? t("run.every_rule") : t("run.one_rule", { name: ruleName ?? t("run.unknown_rule") });
  return (
    <Card title={title} testId={FACTS} actions={<Badge tone={look.tone}>{t(look.key)}</Badge>}>
      <p>{t("run.note")}</p>
      {windowReady(window) ? <p>{t("run.days", { from: formatDay(window.from, locale), to: formatDay(window.to, locale) })}</p> : null}
      <dl className="period-figures">
        {figures.map(({ id, label, count }) => <div key={id} className="period-figure"><dt>{label}</dt><dd>{count}</dd></div>)}
      </dl>
    </Card>
  );
}

/** The engine writes the lines after it answered, so the page asks until it is done. */
function Applying({ id, actions, onDone }: { readonly id: string; readonly actions: RunActions; readonly onDone: () => void }) {
  const { t } = useTranslation();
  const asked = useMemo(() => ({
    job: async (run: string) => {
      const found = await actions.state(run);
      return isFailure(found) ? found : { state: found.status === "applying" ? "waiting" as const : "done" as const };
    },
  }), [actions]);
  const job = useJob(asked, onDone, id);
  return (
    <Notice tone="info" testId={APPLYING} action={job.phase === "late" ? <Button onClick={job.again}>{t("bench.check_again")}</Button> : null}>
      {job.phase === "late" ? t("run.applying_late") : t("run.applying_now")}
    </Notice>
  );
}

function toggle(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}
