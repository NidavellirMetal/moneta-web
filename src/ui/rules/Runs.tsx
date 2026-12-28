import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import type { RuleCatalog } from "../../api/ruleCatalog.ts";
import type { RulesActions } from "../../api/rules.ts";
import { byRuleset, type RunView } from "../../domain/reclassify.ts";
import { EVERY_RULE } from "../../domain/rules.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { Column } from "../kit/look.ts";
import { RowList } from "../kit/RowList.tsx";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { PreviewDialog } from "./PreviewDialog.tsx";
import { statusLook } from "./runStatus.ts";

const PREFIX = "runs";
const OPEN = "runs-open";
const LIST = "runs-list";
const EMPTY = "runs-empty";
const PARTIAL = "runs-partial";

/** Every time that the rules ran over registered lines. The engine keeps a run for 180 days. */
export function Runs({ runs, rules, catalog, onNavigate }: {
  readonly runs: RunActions;
  readonly rules: Pick<RulesActions, "list">;
  readonly catalog: RuleCatalog;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const loaded = useLoad(runs.list);
  const names = useLoad(useCallback(() => rules.list(EVERY_RULE), [rules]));
  const what = t("run.what");
  return (
    <div className="stack">
      <p>{t("run.list_text")}</p>
      <div className="actions"><Button variant="primary" testId={OPEN} onClick={() => { setOpen(true); }}>{t("run.reapply")}</Button></div>
      {open ? <PreviewDialog accounts={catalog.accounts} runs={runs} onClose={() => { setOpen(false); }} onNavigate={onNavigate} /> : null}
      {loaded.value === null ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} /> : (
        <>
          <Reloaded prefix={PREFIX} what={what} load={loaded} />
          {loaded.value.complete ? null : <p data-testid={PARTIAL}>{t("bench.partial", { count: loaded.value.items.length })}</p>}
          {loaded.value.items.length === 0
            ? <EmptyState testId={EMPTY} text={t("run.empty")} />
            : <RunList rows={byRuleset(loaded.value.items)} nameOf={(id) => names.value?.items.find((rule) => rule.id === id)?.name} onNavigate={onNavigate} />}
        </>
      )}
    </div>
  );
}

function RunList({ rows, nameOf, onNavigate }: {
  readonly rows: readonly RunView[];
  readonly nameOf: (ruleId: string) => string | undefined;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const wide = useMedia(WIDE);
  const title = (run: RunView) => run.ruleId === null ? t("run.every_rule") : t("run.one_rule", { name: nameOf(run.ruleId) ?? t("run.unknown_rule") });
  const status = (run: RunView) => {
    const look = statusLook(run.status);
    return <Badge tone={look.tone}>{t(look.key)}</Badge>;
  };
  const shared = { rows, rowId: (run: RunView) => run.id, rowHref: (run: RunView) => `/rules/runs/${run.id}`, onNavigate, testId: LIST };
  const columns: readonly Column<RunView>[] = [
    { id: "rules", header: t("run.rules"), main: true, wide: true, cell: title },
    { id: "version", header: t("run.version"), align: "end", cell: (run) => run.rulesetVersion },
    { id: "would", header: t("run.changes"), align: "end", cell: (run) => run.wouldChange },
    { id: "status", header: t("run.status"), cell: status },
  ];
  return wide ? (
    <DataTable
      {...shared}
      caption={t("run.caption")}
      columns={columns}
    />
  ) : (
    <RowList
      {...shared}
      label={t("run.caption")}
      face={(run) => ({ title: title(run), end: status(run), detail: t("run.row", { count: run.wouldChange, version: run.rulesetVersion }) })}
    />
  );
}
