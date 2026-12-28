import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { BenchActions } from "../../api/workbench.ts";
import { aliasForm, aliasProblems, byRank, type AliasField, type AliasForm } from "../../domain/alias.ts";
import type { Alias } from "../../domain/workbench.ts";
import { Button } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Field } from "../kit/Field.tsx";
import type { Column } from "../kit/look.ts";
import { useToast } from "../kit/Toast.tsx";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";

const PREFIX = "aliases";
const LIST = "aliases-list";
const EMPTY = "aliases-empty";
const PARTIAL = "aliases-partial";
const FORM = "alias-form";
const REMOVE = "alias-remove";

type Open = { readonly kind: "form"; readonly alias: Alias | null } | { readonly kind: "remove"; readonly alias: Alias };

interface Acts {
  readonly edit: (alias: Alias) => void;
  readonly remove: (alias: Alias) => void;
}

/** One name for the many texts of a merchant. The rules and the history use that name. */
export function Merchants({ actions }: { readonly actions: BenchActions }) {
  const { t } = useTranslation();
  const toast = useToast();
  const loaded = useLoad(actions.aliases);
  const [open, setOpen] = useState<Open | null>(null);
  if (loaded.value === null) {
    return <Waiting prefix={PREFIX} what={t("bench.what_aliases")} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  const close = () => { setOpen(null); };
  const done = (text: string) => {
    close();
    toast({ text });
    loaded.reload();
  };
  const rows = byRank(loaded.value.items);
  const acts: Acts = {
    edit: (alias) => { setOpen({ kind: "form", alias }); },
    remove: (alias) => { setOpen({ kind: "remove", alias }); },
  };
  return (
    <div className="stack">
      <Reloaded prefix={PREFIX} what={t("bench.what_aliases")} load={loaded} />
      <p>{t("bench.alias_text")}</p>
      <div className="actions"><Button variant="primary" onClick={() => { setOpen({ kind: "form", alias: null }); }}>{t("bench.add")}</Button></div>
      {loaded.value.complete ? null : <p data-testid={PARTIAL}>{t("bench.partial", { count: rows.length })}</p>}
      {rows.length === 0 ? <EmptyState testId={EMPTY} text={t("bench.no_aliases")} /> : <Shown rows={rows} acts={acts} />}
      {open === null ? null : <OpenDialog open={open} actions={actions} onClose={close} onDone={done} />}
    </div>
  );
}

function OpenDialog({ open, ...rest }: { readonly open: Open; readonly actions: BenchActions; readonly onClose: () => void; readonly onDone: (text: string) => void }) {
  return open.kind === "form" ? <AliasDialog alias={open.alias} {...rest} /> : <RemoveDialog alias={open.alias} {...rest} />;
}

function Shown(props: { readonly rows: readonly Alias[]; readonly acts: Acts }) {
  return useMedia(WIDE) ? <Names {...props} /> : <Blocks {...props} />;
}

function Names({ rows, acts }: { readonly rows: readonly Alias[]; readonly acts: Acts }) {
  const { t } = useTranslation();
  const columns: readonly Column<Alias>[] = [
    { id: "pattern", header: t("bench.pattern"), main: true, wide: true, cell: (alias) => alias.pattern },
    { id: "kind", header: t("bench.kind"), cell: (alias) => t(alias.regex ? "bench.regex" : "bench.glob") },
    { id: "canonical", header: t("bench.canonical"), cell: (alias) => alias.canonical },
    { id: "priority", header: t("bench.priority"), align: "end", cell: (alias) => alias.priority },
    { id: "actions", header: t("rule.actions"), cell: (alias) => <RowButtons alias={alias} acts={acts} /> },
  ];
  return (
    <DataTable
      caption={t("bench.merchants")}
      testId={LIST}
      rows={rows}
      rowId={(alias) => alias.id}
      columns={columns}
    />
  );
}

function Blocks({ rows, acts }: { readonly rows: readonly Alias[]; readonly acts: Acts }) {
  const { t } = useTranslation();
  return (
    <ul className="act-list card" aria-label={t("bench.merchants")} data-testid={LIST}>
      {rows.map((alias) => (
        <li key={alias.id}>
          <div>
            <p><strong>{alias.canonical}</strong></p>
            <p>{alias.pattern}</p>
            <p className="muted">{t("bench.alias_facts", { kind: t(alias.regex ? "bench.regex" : "bench.glob"), priority: alias.priority })}</p>
          </div>
          <RowButtons alias={alias} acts={acts} />
        </li>
      ))}
    </ul>
  );
}

function RowButtons({ alias, acts }: { readonly alias: Alias; readonly acts: Acts }) {
  const { t } = useTranslation();
  const named = (text: string) => `${text}: ${alias.pattern}`;
  return (
    <div className="actions">
      <Button variant="quiet" aria-label={named(t("rule.edit"))} onClick={() => { acts.edit(alias); }}>{t("rule.edit")}</Button>
      <Button variant="quiet" aria-label={named(t("bench.remove"))} onClick={() => { acts.remove(alias); }}>{t("bench.remove")}</Button>
    </div>
  );
}

const PROBLEM = {
  pattern: "bench.pattern_needed",
  canonical: "bench.canonical_needed",
  priority: "bench.priority_needed",
} as const;

function AliasDialog({ alias, actions, onClose, onDone }: {
  readonly alias: Alias | null;
  readonly actions: BenchActions;
  readonly onClose: () => void;
  readonly onDone: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [start] = useState(() => aliasForm(alias));
  const [form, setForm] = useState(start);
  const [checked, setChecked] = useState(false);
  const writing = useAction();
  const problems = checked ? aliasProblems(form) : [];
  const error = (field: AliasField) => problems.includes(field) ? t(PROBLEM[field]) : null;
  const change = (part: Partial<AliasForm>) => { setForm({ ...form, ...part }); };
  const save = () => {
    setChecked(true);
    if (aliasProblems(form).length === 0) {
      const body = { pattern: form.pattern.trim(), canonical: form.canonical.trim(), priority: Number(form.priority), is_regex: form.regex };
      writing.run(() => actions.saveAlias(alias?.id ?? null, body), () => { onDone(t("bench.alias_saved")); });
    }
  };
  return (
    <Dialog
      title={alias === null ? t("bench.add") : t("bench.alias_edit")}
      testId={FORM}
      busy={writing.busy}
      dirty={JSON.stringify(form) !== JSON.stringify(start)}
      onClose={onClose}
      onSubmit={save}
      actions={<Button type="submit" variant="primary" busy={writing.busy}>{t("rule.save")}</Button>}
    >
      <Field label={t("bench.pattern")} help={t(form.regex ? "bench.regex_help" : "bench.glob_help")} error={error("pattern")}>
        {(control) => <input {...control} autoComplete="off" value={form.pattern} onChange={(event) => { change({ pattern: event.target.value }); }} />}
      </Field>
      <label>
        <input type="checkbox" checked={form.regex} onChange={(event) => { change({ regex: event.target.checked }); }} />
        <span>{t("bench.is_regex")}</span>
      </label>
      <Field label={t("bench.canonical")} error={error("canonical")}>
        {(control) => <input {...control} autoComplete="off" value={form.canonical} onChange={(event) => { change({ canonical: event.target.value }); }} />}
      </Field>
      <Field label={t("bench.priority")} help={t("bench.priority_help")} error={error("priority")}>
        {(control) => <input {...control} inputMode="numeric" value={form.priority} onChange={(event) => { change({ priority: event.target.value }); }} />}
      </Field>
      <Alert failure={writing.failure} />
    </Dialog>
  );
}

function RemoveDialog({ alias, actions, onClose, onDone }: {
  readonly alias: Alias;
  readonly actions: BenchActions;
  readonly onClose: () => void;
  readonly onDone: (text: string) => void;
}) {
  const { t } = useTranslation();
  const writing = useAction();
  return (
    <Dialog
      title={t("bench.alias_remove", { pattern: alias.pattern })}
      description={t("bench.alias_remove_text", { name: alias.canonical })}
      first="cancel"
      busy={writing.busy}
      testId={REMOVE}
      onClose={onClose}
      actions={<Button variant="danger" busy={writing.busy} onClick={() => { writing.run(() => actions.deleteAlias(alias.id), () => { onDone(t("bench.alias_removed")); }); }}>{t("bench.remove")}</Button>}
    >
      <Alert failure={writing.failure} />
    </Dialog>
  );
}
