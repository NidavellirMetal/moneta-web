import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LegacyPage, TaxonomyActions } from "../../api/taxonomy.ts";
import type { Locale } from "../../domain/format.ts";
import { inOrder, type LegacyMap } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { CheckField, SelectField, TextField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { SaveDialog } from "../SaveDialog.tsx";

const PREFIX = "legacy";
const LIST = "legacy-list";
const NEW = "legacy-new";
const APPLY = "legacy-apply";
const APPLY_FAILED = "legacy-apply-error";
const EMPTY = "legacy-empty";
const DIALOG = "mapping";
const TARGET = "mapping-target";
const CATEGORY = "mapping-category";
const LABEL = "mapping-label";
/** The limit of the engine. */
const LONGEST = 80;

interface Choice {
  readonly id: string;
  readonly name: string;
}

type Open = { readonly row: LegacyMap | null } | null;

/** What each name of the old workbook is called now. The migration reads it. */
export function Legacy({ actions }: { readonly actions: TaxonomyActions }) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.legacy(), [actions]));
  const what = t("tax.legacy_what");
  if (loaded.value === null) {
    return <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  return (
    <>
      <Reloaded prefix={PREFIX} what={what} load={loaded} />
      <Rows page={loaded.value} actions={actions} onChanged={loaded.reload} />
    </>
  );
}

function Rows({ page, actions, onChanged }: { readonly page: LegacyPage; readonly actions: TaxonomyActions; readonly onChanged: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const applying = useAction();
  const [open, setOpen] = useState<Open>(null);
  const choices = choicesOf(page, useLocale());
  const ready = page.rows.filter((row) => row.subcategoryId !== "" && !row.applied).length;
  const apply = () => {
    applying.run(actions.applyLegacy, ({ applied }) => {
      onChanged();
      toast({ text: t("tax.applied_count", { count: applied }) });
    });
  };
  const add = <Button testId={NEW} onClick={() => { setOpen({ row: null }); }}>{t("tax.legacy_new")}</Button>;
  return (
    <>
      <p className="muted">{t("tax.legacy_text")}</p>
      {page.rows.length === 0 ? <EmptyState testId={EMPTY} text={t("tax.legacy_none")} action={add} /> : (
        <>
          <div className="actions">
            {add}
            <Button testId={APPLY} busy={applying.busy} blocked={ready === 0 ? t("tax.apply_none") : null} onClick={apply}>{t("tax.apply", { count: ready })}</Button>
          </div>
          <Alert testId={APPLY_FAILED} failure={applying.failure} />
          <ul className="lines card" aria-label={t("tax.legacy")} data-testid={LIST}>
            {page.rows.map((row) => <Line key={row.id} row={row} page={page} choices={choices} onEdit={() => { setOpen({ row }); }} />)}
          </ul>
        </>
      )}
      {open === null ? null : open.row === null
        ? <NewDialog actions={actions} onSaved={onChanged} onClose={() => { setOpen(null); }} />
        : <MapDialog row={open.row} page={page} choices={choices} actions={actions} onSaved={onChanged} onClose={() => { setOpen(null); }} />}
    </>
  );
}

/** Every subcategory under the name of its category. */
function choicesOf(page: LegacyPage, locale: Locale): readonly Choice[] {
  return inOrder(page.categories).flatMap((category) => page.subcategories
    .filter((row) => row.categoryId === category.id)
    .map((row) => ({ id: row.id, name: `${labelText(category.label, locale)} · ${labelText(row.label, locale)}` })));
}

function Line({ row, page, choices, onEdit }: { readonly row: LegacyMap; readonly page: LegacyPage; readonly choices: readonly Choice[]; readonly onEdit: () => void }) {
  const { t } = useTranslation();
  const old = `${row.legacyCategory} · ${row.legacyLabel}`;
  const now = choices.find((choice) => choice.id === row.subcategoryId)?.name;
  const tags = page.tags.filter((tag) => row.tagIds.includes(tag.id)).map((tag) => tag.name);
  return (
    <li>
      <span className="lines-main">
        <span>{old}</span>
        <span className="muted">{now === undefined ? t("tax.unmapped") : t("tax.mapped", { name: [now, ...tags].join(", ") })}</span>
      </span>
      {row.applied ? <Badge tone="ok">{t("tax.applied")}</Badge> : null}
      <Button aria-label={t("tax.edit_name", { name: old })} onClick={onEdit}>{t("tax.edit")}</Button>
    </li>
  );
}

function MapDialog({ row, page, choices, actions, onSaved, onClose }: {
  readonly row: LegacyMap;
  readonly page: LegacyPage;
  readonly choices: readonly Choice[];
  readonly actions: TaxonomyActions;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [target, setTarget] = useState(row.subcategoryId);
  const [tagIds, setTagIds] = useState(row.tagIds);
  const flip = (id: string, on: boolean) => { setTagIds((held) => on ? [...held, id] : held.filter((item) => item !== id)); };
  return (
    <SaveDialog
      title={t("tax.edit_name", { name: `${row.legacyCategory} · ${row.legacyLabel}` })}
      testId={DIALOG}
      dirty={target !== row.subcategoryId || [...tagIds].sort().join(" ") !== [...row.tagIds].sort().join(" ")}
      body={{ id: row.id, subcategoryId: target, tagIds }}
      done={t("tax.legacy_saved")}
      onSave={actions.saveLegacy}
      onSaved={onSaved}
      onClose={onClose}
    >
      {() => (
        <>
          <SelectField label={t("tax.legacy_target")} testId={TARGET} value={target} options={[{ id: "", name: t("tax.legacy_nothing") }, ...choices]} onPick={setTarget} />
          {page.tags.length === 0 ? null : (
            <fieldset>
              <legend>{t("tax.tags")}</legend>
              {page.tags.map((tag) => <CheckField key={tag.id} label={tag.name} checked={tagIds.includes(tag.id)} onChange={(on) => { flip(tag.id, on); }} />)}
            </fieldset>
          )}
        </>
      )}
    </SaveDialog>
  );
}

function NewDialog({ actions, onSaved, onClose }: { readonly actions: TaxonomyActions; readonly onSaved: () => void; readonly onClose: () => void }) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [label, setLabel] = useState("");
  const body = { legacyCategory: category.trim(), legacyLabel: label.trim() };
  return (
    <SaveDialog
      title={t("tax.legacy_new")}
      testId={DIALOG}
      dirty={category !== "" || label !== ""}
      body={body.legacyCategory === "" || body.legacyLabel === "" ? null : body}
      done={t("tax.legacy_added")}
      onSave={actions.createLegacy}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => (
        <>
          <TextField label={t("tax.legacy_category")} testId={CATEGORY} maxLength={LONGEST} value={category} error={need(body.legacyCategory === "")} onText={setCategory} />
          <TextField label={t("tax.legacy_label")} testId={LABEL} maxLength={LONGEST} value={label} error={need(body.legacyLabel === "")} onText={setLabel} />
        </>
      )}
    </SaveDialog>
  );
}
