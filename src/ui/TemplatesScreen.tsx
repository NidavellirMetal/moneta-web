import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../api/ledger.ts";
import { isFailure, refused, type Failure } from "../api/outcome.ts";
import { ruleNames } from "../domain/taxonomy.ts";
import type { SplitTemplate } from "../domain/templates.ts";
import { barePath } from "../domain/txnPath.ts";
import type { TxnCatalog } from "../domain/txnRead.ts";
import { codeLabel } from "../domain/review.ts";
import { Button, ButtonLink } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import { openLink } from "./kit/links.ts";
import { useToast } from "./kit/Toast.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { useAction, useLoad } from "./remote.ts";
import { Alert, Reloaded, Waiting } from "./Remote.tsx";
import { TemplateEditor } from "./TemplateEditor.tsx";

const PREFIX = "templates";
const LIST = "/templates";
const NEW = "/templates/new";
const EMPTY = "templates-empty";
const CREATE = "templates-new";
const REMOVE = "templates-remove";
const REMOVING = "templates-removing";

const GONE = refused(404, "not_found");

interface Loaded {
  readonly catalog: TxnCatalog;
  readonly rows: readonly SplitTemplate[];
}

/** The split templates, and the one that is open. */
export function TemplatesScreen({ path, actions, onNavigate }: {
  readonly path: string;
  readonly actions: LedgerActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => loadAll(actions), [actions]));
  if (loaded.value === null) {
    return <Waiting prefix={PREFIX} what={t("txn.templates")} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  const { catalog, rows } = loaded.value;
  const id = barePath(path).slice(LIST.length + 1);
  const chosen = rows.find((row) => row.id === id) ?? null;
  if (id !== "" && (chosen !== null || path === NEW)) {
    return (
      <TemplateEditor
        key={id}
        template={chosen}
        catalog={catalog}
        actions={actions}
        onClose={() => { onNavigate(LIST); }}
        onSaved={() => {
          loaded.reload();
          onNavigate(LIST);
        }}
      />
    );
  }
  return (
    <>
      <Reloaded prefix={PREFIX} what={t("txn.templates")} load={loaded} />
      <Alert failure={id === "" ? null : GONE} />
      <p>{t("txn.templates_text")}</p>
      {rows.length === 0
        ? <EmptyState testId={EMPTY} text={t("txn.templates_none")} action={<ButtonLink variant="primary" testId={CREATE} href={NEW} onNavigate={onNavigate}>{t("txn.template_new")}</ButtonLink>} />
        : (
          <>
            <ul className="lines card" data-testid={PREFIX}>
              {rows.map((row) => <Item key={row.id} row={row} catalog={catalog} actions={actions} onNavigate={onNavigate} onRemoved={loaded.reload} />)}
            </ul>
            <ButtonLink variant="primary" testId={CREATE} href={NEW} onNavigate={onNavigate}>{t("txn.template_new")}</ButtonLink>
          </>
        )}
    </>
  );
}

async function loadAll(actions: LedgerActions): Promise<Loaded | Failure> {
  const [catalog, templates] = await Promise.all([actions.catalog(), actions.templates.list()]);
  if (isFailure(catalog)) {
    return catalog;
  }
  return isFailure(templates) ? templates : { catalog, rows: templates.rows };
}

function Item({ row, catalog, actions, onNavigate, onRemoved }: {
  readonly row: SplitTemplate;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onNavigate: (path: string) => void;
  readonly onRemoved: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [asking, setAsking] = useState(false);
  const labels = row.parts.map((part) => `${codeLabel(catalog.scopes, part.scopeCode, locale)} · ${codeLabel(catalog.categories, part.categoryCode, locale)}`);
  return (
    <li>
      <span className="lines-main">
        <a href={`${LIST}/${row.id}`} onClick={openLink(onNavigate)}>{row.name}</a>
        <span className="muted">{`${t("txn.parts", { count: row.parts.length })}: ${labels.join(", ")}`}</span>
      </span>
      <Button variant="quiet" testId={REMOVE} aria-label={t("txn.template_remove_name", { name: row.name })} onClick={() => { setAsking(true); }}>{t("txn.remove")}</Button>
      {asking ? <RemoveTemplate row={row} actions={actions} onClose={() => { setAsking(false); }} onRemoved={onRemoved} /> : null}
    </li>
  );
}

const IN_USE = "referenced_by_rules";

/** A rule can use the template. The person then sees which ones, and may turn them off. */
function RemoveTemplate({ row, actions, onClose, onRemoved }: {
  readonly row: SplitTemplate;
  readonly actions: LedgerActions;
  readonly onClose: () => void;
  readonly onRemoved: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const removing = useAction(row.id);
  const [rules, setRules] = useState<readonly string[] | null>(null);
  const remove = () => {
    removing.run(() => actions.templates.remove(row.id, rules !== null), () => {
      toast({ text: t("txn.template_removed") });
      onClose();
      onRemoved();
    }, (failure) => { setRules(failure.code === IN_USE ? ruleNames(failure.body) : rules); });
  };
  return (
    <Dialog
      title={t("txn.template_remove_name", { name: row.name })}
      description={t("txn.template_remove_text")}
      testId={REMOVING}
      first="cancel"
      busy={removing.busy}
      onClose={onClose}
      actions={<Button variant="danger" busy={removing.busy} onClick={remove}>{rules === null ? t("txn.remove") : t("txn.template_remove_rules")}</Button>}
    >
      {rules === null ? null : (
        <>
          <p>{t("txn.template_rules")}</p>
          <ul>{rules.map((name) => <li key={name}>{name}</li>)}</ul>
        </>
      )}
      <Alert failure={removing.failure?.code === IN_USE ? null : removing.failure} />
    </Dialog>
  );
}
