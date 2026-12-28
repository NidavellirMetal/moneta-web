import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import type { RuleList, RulesActions } from "../../api/rules.ts";
import { canReorder, EVERY_RULE, ruleHref, ruleQuery, type RuleQuery, type RuleRow } from "../../domain/rules.ts";
import { RULE_TAB_HREF } from "../../domain/workbench.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useMedia } from "../kit/useMedia.ts";
import { readFor, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { PreviewDialog } from "./PreviewDialog.tsx";
import { ArchiveDialog, BulkBar, useSelection } from "./Bulk.tsx";
import { Cards } from "./Cards.tsx";
import { RuleFilters } from "./Filters.tsx";
import { Groups } from "./Groups.tsx";
import type { RowActs, RulesShown } from "./look.ts";
import { Table } from "./Table.tsx";
import { useSentences } from "./sentences.ts";
import { useOrder, type Order } from "./useOrder.ts";
import { useRowActs } from "./useRowActs.ts";

/** The sentences need more room than the lines of another table. */
const ROOMY = "(min-width: 760px)";

const RULES = "rules";
const NEW = "rules-new";
const ORDER = "rules-order";
const EMPTY = "rules-empty";
const NO_RESULT = "rules-no-result";
const ERROR = "rules-write-error";

interface ListProps {
  readonly path: string;
  readonly actions: RulesActions & NameActions;
  readonly runs: RunActions;
  readonly catalog: RuleCatalog;
  /** The groups changed, so their names have to be read again. */
  readonly onGroups: () => void;
  readonly onNavigate: (path: string) => void;
}

/** The rules in the order that they run, with their filters. */
export function List(props: ListProps) {
  const { path, actions, catalog, onGroups, onNavigate } = props;
  const { t } = useTranslation();
  const href = ruleHref(ruleQuery(path));
  const loaded = useLoad(useCallback(() => readFor(ruleQuery(href), actions.list(ruleQuery(href))), [actions, href]), { keep: true });
  const shown = loaded.value;
  return (
    <>
      <div className="actions">
        <ButtonLink variant="primary" href="/rules/new" testId={NEW} onNavigate={onNavigate}>{t("rule.new")}</ButtonLink>
        <Groups actions={actions} groups={catalog.groups} onChanged={() => { onGroups(); loaded.reload(); }} />
      </div>
      <RuleFilters query={ruleQuery(href)} groups={catalog.groups} onChange={(next) => { onNavigate(ruleHref(next)); }} />
      {shown === null
        ? <Waiting prefix={RULES} what={t("rule.what")} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={RULES} what={t("rule.what")} load={loaded} />
            <Rules {...props} list={shown.page} query={shown.query} onChanged={loaded.reload} />
          </>
        )}
    </>
  );
}

function Rules({ list, query, actions, runs, catalog, onChanged, onNavigate }: ListProps & {
  readonly list: RuleList;
  readonly query: RuleQuery;
  readonly onChanged: () => void;
}) {
  const able = canReorder(query) && list.complete;
  const order = useOrder(list, able, actions, onChanged);
  const sentences = useSentences(actions, catalog, list.items.map((rule) => rule.action));
  const [applying, setApplying] = useState<RuleRow | null>(null);
  const [archiving, setArchiving] = useState<readonly RuleRow[]>([]);
  const selection = useSelection(order.rows);
  const writes = useRowActs(actions, onChanged);
  const acts: RowActs = {
    ...writes,
    able,
    onNavigate,
    move: order.move,
    apply: setApplying,
    archive: (rule) => { setArchiving([rule]); },
  };
  return (
    <>
      <Alert testId={ERROR} failure={writes.failure ?? order.saving.failure} />
      <p className="sr-only" role="status">{order.said}</p>
      {order.rows.length === 0 ? <NoRules query={query} onNavigate={onNavigate} /> : (
        <div onKeyDown={order.onKeyDown}>
          <Shown rows={order.rows} groups={catalog.groups} sentences={sentences} selection={selection.box} acts={acts} />
        </div>
      )}
      {order.changed
        ? <OrderBar order={order} />
        : <BulkBar rows={selection.chosen} groups={catalog.groups} writes={writes} onArchive={() => { setArchiving(selection.chosen); }} onClear={selection.clear} />}
      {applying === null ? null : <PreviewDialog rule={applying} runs={runs} accounts={catalog.accounts} onClose={() => { setApplying(null); }} onNavigate={onNavigate} />}
      {archiving.length === 0 ? null : (
        <ArchiveDialog
          rows={archiving}
          actions={actions}
          onClose={() => { setArchiving([]); }}
          onDone={() => {
            setArchiving([]);
            selection.clear();
            onChanged();
          }}
        />
      )}
    </>
  );
}

function NoRules({ query, onNavigate }: { readonly query: RuleQuery; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  return canReorder(query)
    ? <EmptyState testId={EMPTY} text={t("rule.empty")} action={<ButtonLink href={RULE_TAB_HREF.suggestions} onNavigate={onNavigate}>{t("bench.suggestions")}</ButtonLink>} />
    : <EmptyState testId={NO_RESULT} text={t("rule.no_result")} action={<ButtonLink href={ruleHref(EVERY_RULE)} onNavigate={onNavigate}>{t("kit.filter.clear")}</ButtonLink>} />;
}

function Shown(props: RulesShown) {
  return useMedia(ROOMY) ? <Table {...props} /> : <Cards {...props} />;
}

/** The order counts only once it is saved, so a rule can move many places in one go. */
function OrderBar({ order }: { readonly order: Order }) {
  const { t } = useTranslation();
  return (
    <div className="bulk-bar" role="group" aria-label={t("rule.order")} data-testid={ORDER}>
      <p>{t("rule.order_changed")}</p>
      <Button onClick={order.reset}>{t("rule.order_reset")}</Button>
      <Button variant="primary" busy={order.saving.busy} onClick={order.save}>{t("rule.order_save")}</Button>
    </div>
  );
}

