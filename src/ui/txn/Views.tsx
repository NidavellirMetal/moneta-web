import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { SavedView } from "../../domain/savedViews.ts";
import type { ViewActions } from "../../api/views.ts";
import { listHref, readFilter, viewQuery, type LineFilter } from "../../domain/filters.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field } from "../kit/Field.tsx";
import { openLink } from "../kit/links.ts";
import { useToast } from "../kit/Toast.tsx";
import { useAction, useLoad, type Action } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";

const OPEN = "txn-views";
const DIALOG = "txn-views-dialog";
const NAME = "txn-view-name";
const SAVE = "txn-view-save";
const LONGEST = 60;

/** The filters that the person gave a name. */
export function Views({ actions, filter, onNavigate }: {
  readonly actions: ViewActions;
  readonly filter: LineFilter;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button testId={OPEN} onClick={() => { setOpen(true); }}>{t("txn.views")}</Button>
      {open ? (
        <ViewsDialog
          actions={actions}
          filter={filter}
          onClose={() => { setOpen(false); }}
          onOpen={(path) => {
            setOpen(false);
            onNavigate(path);
          }}
        />
      ) : null}
    </>
  );
}

function ViewsDialog({ actions, filter, onClose, onOpen }: {
  readonly actions: ViewActions;
  readonly filter: LineFilter;
  readonly onClose: () => void;
  readonly onOpen: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const views = useLoad(actions.list);
  const [name, setName] = useState("");
  const writing = useAction();
  const query = viewQuery(filter);
  const problem = query === "" ? t("txn.view_no_filters") : name.trim() === "" ? t("txn.view_name_first") : null;
  const save = () => {
    if (problem === null) {
      writing.run(() => actions.save(name.trim(), query), (next) => {
        views.replace(next);
        setName((now) => now === name ? "" : now);
        toast({ text: t("txn.view_saved") });
      });
    }
  };
  return (
    <Dialog
      title={t("txn.views_title")}
      testId={DIALOG}
      cancel={t("kit.close")}
      busy={writing.busy}
      onClose={onClose}
      onSubmit={save}
      actions={<Button type="submit" variant="primary" testId={SAVE} busy={writing.busy} blocked={problem}>{t("txn.view_save")}</Button>}
    >
      {views.value === null
        ? <Waiting prefix={OPEN} what={t("txn.views_what")} failure={views.failure} onRetry={views.reload} />
        : (
          <>
            <Reloaded prefix={OPEN} what={t("txn.views_what")} load={views} />
            <Names rows={views.value.rows} actions={actions} writing={writing} onOpen={onOpen} onRemoved={views.replace} />
          </>
        )}
      <Field label={t("txn.view_name")} help={filter.q === "" ? t("txn.view_text") : `${t("txn.view_text")} ${t("txn.view_no_search")}`}>
        {(control) => <input {...control} type="text" data-testid={NAME} maxLength={LONGEST} value={name} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
      <Alert failure={writing.failure} />
    </Dialog>
  );
}

function Names({ rows, actions, writing, onOpen, onRemoved }: {
  readonly rows: readonly SavedView[];
  readonly actions: ViewActions;
  readonly writing: Action;
  readonly onOpen: (path: string) => void;
  readonly onRemoved: (next: { readonly rows: readonly SavedView[] }) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const remove = (name: string) => {
    writing.run(() => actions.remove(name), (next) => {
      onRemoved(next);
      toast({ text: t("txn.view_removed") });
    });
  };
  if (rows.length === 0) {
    return <p>{t("txn.views_none")}</p>;
  }
  return (
    <ul className="lines" aria-label={t("txn.views_title")}>
      {rows.map((view) => (
        <li key={view.name}>
          <a className="lines-main" href={listHref(readFilter(`?${view.query}`))} onClick={openLink(onOpen)}>{view.name}</a>
          <Button variant="quiet" aria-label={t("txn.view_remove", { name: view.name })} busy={writing.busy} onClick={() => { remove(view.name); }}>{t("txn.remove")}</Button>
        </li>
      ))}
    </ul>
  );
}
