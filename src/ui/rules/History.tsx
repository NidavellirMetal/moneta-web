import { useCallback, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import type { BenchActions } from "../../api/workbench.ts";
import { formatInstant } from "../../domain/format.ts";
import { historyId, type Revision } from "../../domain/workbench.ts";
import { errorText } from "../../i18n/messages.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { personName } from "../txn/labels.ts";
import { useSentences } from "./sentences.ts";

const PREFIX = "history";
const LIST = "history-list";
const BACK = "history-back";
const RESTORE = "history-restore";

/** The notes that the engine writes itself. Another note is what a person wrote. */
const NOTES = {
  duplicate: "bench.note_duplicate",
  archive: "bench.note_archive",
  restore: "bench.note_restore",
  reorder: "bench.note_reorder",
  enable: "bench.note_enable",
  disable: "bench.note_disable",
  move: "bench.note_move",
  import: "bench.note_import",
} as const;

const FIELDS = {
  name: "rule.name",
  description: "rule.description",
  group_id: "rule.group",
  priority: "bench.field_order",
  enabled: "bench.field_enabled",
  match: "rule.when",
  action: "rule.does",
  origin: "rule.origin",
  archived_at: "bench.field_archived",
} as const;

interface HistoryProps {
  readonly path: string;
  readonly actions: BenchActions;
  readonly names: NameActions;
  readonly onNavigate: (path: string) => void;
}

/** The versions of one rule. Restoring one makes a new version from it, and the history stays. */
export function History({ path, actions, names, onNavigate }: HistoryProps) {
  const { t } = useTranslation();
  const id = historyId(path) ?? "";
  const loaded = useLoad(useCallback(() => actions.revisions(id), [actions, id]));
  const catalog = useLoad(useCallback(() => names.catalog(), [names]));
  const failure = loaded.failure ?? catalog.failure;
  const reload = () => { loaded.reload(); catalog.reload(); };
  const what = t("bench.what_history");
  return (
    <>
      <div className="actions"><ButtonLink href={`/rules/${id}`} testId={BACK} onNavigate={onNavigate}>{t("rule.edit")}</ButtonLink></div>
      {loaded.value === null || catalog.value === null
        ? <Waiting prefix={PREFIX} what={what} failure={failure} onRetry={reload} />
        : (
          <div className="stack">
            <Reloaded prefix={PREFIX} what={what} load={{ failure, reload }} />
            <Versions id={id} items={loaded.value.items} catalog={catalog.value} actions={actions} names={names} onNavigate={onNavigate} />
          </div>
        )}
    </>
  );
}

function Versions({ id, items, catalog, actions, names, onNavigate }: Omit<HistoryProps, "path"> & {
  readonly id: string;
  readonly items: readonly Revision[];
  readonly catalog: RuleCatalog;
}) {
  const { t, i18n } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const sentences = useSentences(names, catalog, items.map((item) => item.action));
  const restoring = useAction(id);
  const [chosen, setChosen] = useState<Revision | null>(null);
  const newest = [...items].sort((left, right) => right.version - left.version);
  const [current] = newest;
  const { failure } = restoring;
  // A version brings its name and its place back, and another rule can have one of them by now.
  const refusal = failure?.code === "conflict" ? t("bench.version_taken") : failure && errorText(i18n, failure);
  return (
    <>
      <ol className="act-list card" aria-label={t("bench.history")} data-testid={LIST}>
        {newest.map((item) => (
          <li key={item.version}>
            <div>
              <p><strong>{t("bench.version", { version: item.version })}</strong> {item === current ? <Badge tone="ok">{t("bench.current")}</Badge> : null}</p>
              <p className="muted">{t("bench.changed_by", { name: personName(catalog, item.by) ?? t("bench.someone"), at: formatInstant(item.at, locale) })}</p>
              <p>{noteText(t, item)}</p>
              <p>{t("rule.when_text", { text: sentences.when(item.match) })}</p>
              <p><span aria-hidden="true">→ </span>{sentences.does(item.action)}</p>
            </div>
            {item === current ? null : (
              <Button aria-label={`${t("bench.restore")}: ${t("bench.version", { version: item.version })}`} onClick={() => { setChosen(item); }}>{t("bench.restore")}</Button>
            )}
          </li>
        ))}
      </ol>
      {chosen === null ? null : (
        <Dialog
          title={t("bench.restore_title", { version: chosen.version })}
          description={t("bench.restore_text")}
          first="cancel"
          busy={restoring.busy}
          testId={RESTORE}
          onClose={() => { setChosen(null); }}
          actions={(
            <Button
              variant="primary"
              busy={restoring.busy}
              onClick={() => {
                restoring.run(() => actions.restore(id, chosen.version), () => {
                  toast({ text: t("bench.version_restored", { version: chosen.version }) });
                  onNavigate(`/rules/${id}`);
                });
              }}
            >
              {t("bench.restore")}
            </Button>
          )}
        >
          <Notice tone="error">{refusal}</Notice>
        </Dialog>
      )}
    </>
  );
}

/** What changed. The first version has every field, so it says only that the rule is new. */
function noteText(t: TFunction, item: Revision): string {
  const known = Object.hasOwn(NOTES, item.note) ? NOTES[item.note as keyof typeof NOTES] : null;
  const fields = item.fields.map((field) => Object.hasOwn(FIELDS, field) ? t(FIELDS[field as keyof typeof FIELDS]) : field);
  const changed = item.version === 1 ? t("bench.created") : t("bench.changed_fields", { fields: fields.join(", ") });
  if (known !== null) {
    return t(known);
  }
  return item.note === "" ? changed : `${changed} ${t("rule.quoted", { text: item.note })}`;
}
