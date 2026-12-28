import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { TagBody, TaxonomyActions } from "../../api/taxonomy.ts";
import { TAG_KINDS, tagKind, type TaxTag } from "../../domain/taxonomy.ts";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { SelectField, TextField } from "../kit/Inputs.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { SaveDialog } from "../SaveDialog.tsx";
import { useNames } from "./useNames.ts";

const PREFIX = "tags";
const LIST = "tags-list";
const NEW = "tags-new";
const EMPTY = "tags-empty";
const DIALOG = "tag";
const NAME = "tag-name";
const KIND = "tag-kind";
/** The limit of the engine. */
const LONGEST = 40;

type Open = { readonly tag: TaxTag | null } | null;

/** The tags, by name. */
export function Tags({ actions }: { readonly actions: TaxonomyActions }) {
  const { t } = useTranslation();
  const { tags: kinds } = useNames();
  const [open, setOpen] = useState<Open>(null);
  const loaded = useLoad(useCallback(() => actions.tags(), [actions]));
  const what = t("tax.tags_what");
  if (loaded.value === null) {
    return <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  const rows = [...loaded.value.items].sort((a, b) => a.name.localeCompare(b.name));
  const add = <Button variant="primary" testId={NEW} onClick={() => { setOpen({ tag: null }); }}>{t("tax.tag_new")}</Button>;
  return (
    <>
      <Reloaded prefix={PREFIX} what={what} load={loaded} />
      {rows.length === 0 ? <EmptyState testId={EMPTY} text={t("tax.tags_none")} action={add} /> : (
        <>
          <div className="actions">{add}</div>
          <ul className="lines card" aria-label={t("tax.tags")} data-testid={LIST}>
            {rows.map((tag) => (
              <li key={tag.id}>
                <span className="lines-main">
                  <span>{tag.name}</span>
                  <span className="muted">{kinds[tagKind(tag.kind)]}</span>
                </span>
                <Button aria-label={t("tax.edit_name", { name: tag.name })} onClick={() => { setOpen({ tag }); }}>{t("tax.edit")}</Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {open === null ? null : <TagDialog tag={open.tag} actions={actions} onSaved={loaded.reload} onClose={() => { setOpen(null); }} />}
    </>
  );
}

/** What the dialog says and does, for a new tag and for one that is there. */
function useTagTask(tag: TaxTag | null, actions: TaxonomyActions) {
  const { t } = useTranslation();
  if (tag === null) {
    return { before: { name: "", kind: tagKind("trip") }, title: t("tax.tag_new"), done: t("tax.tag_added"), save: actions.createTag };
  }
  return {
    before: { name: tag.name, kind: tagKind(tag.kind) },
    title: t("tax.edit_name", { name: tag.name }),
    description: t("tax.tag_text"),
    done: t("tax.tag_saved"),
    save: (body: TagBody) => actions.saveTag(tag.id, body),
  };
}

function TagDialog({ tag, actions, onSaved, onClose }: {
  readonly tag: TaxTag | null;
  readonly actions: TaxonomyActions;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const { tags: kinds } = useNames();
  const { before, title, description, done, save } = useTagTask(tag, actions);
  const [draft, setDraft] = useState(before);
  const name = draft.name.trim();
  return (
    <SaveDialog
      title={title}
      description={description}
      testId={DIALOG}
      dirty={draft.name !== before.name || draft.kind !== before.kind}
      body={name === "" ? null : { name, kind: draft.kind }}
      done={done}
      onSave={save}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => (
        <>
          <TextField label={t("tax.name")} testId={NAME} maxLength={LONGEST} value={draft.name} error={need(name === "")} onText={(text) => { setDraft((now) => ({ ...now, name: text })); }} />
          <SelectField label={t("tax.kind")} testId={KIND} value={draft.kind} options={TAG_KINDS.map((id) => ({ id, name: kinds[id] }))} onPick={(kind) => { setDraft((now) => ({ ...now, kind })); }} />
        </>
      )}
    </SaveDialog>
  );
}
