import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { bulkBody, planOf, relabeled, type BulkPlan, type LabelEdit } from "../../domain/bulk.ts";
import { formatMinor } from "../../domain/format.ts";
import type { TxnCatalog, TxnRow } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { LabelField, TagPicker } from "../PartFields.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { choiceName } from "./labels.ts";
import { useSubcategories } from "../useSubcategories.ts";

const DIALOG = "txn-label";
const SAVE = "txn-label-save";

/** The label that the dialog changes. */
export type LabelKind = LabelEdit["kind"];

/** Put one label on one line or on many. Lines with several parts are left out. */
export function LabelDialog({ kind, rows, catalog, actions, onClose, onSaved }: {
  readonly kind: LabelKind;
  readonly rows: readonly TxnRow[];
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onClose: () => void;
  /** The lines as they are now. */
  readonly onSaved: (rows: readonly TxnRow[]) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [edit, setEdit] = useState(() => firstEdit(kind, rows));
  const saving = useAction();
  const subcategories = useSubcategories(actions, edit.kind === "category" ? [edit.categoryId] : []);
  const plan = planOf(rows, edit, catalog);
  const body = bulkBody(plan, edit, { ...catalog, subcategories: subcategories.rows, known: subcategories.known });
  const titles: Record<LabelKind, string> = { scope: t("txn.change_scope"), category: t("txn.change_category"), tags: t("txn.change_tags") };
  const save = () => {
    if (body !== null && plan.rows.length > 0) {
      saving.run(() => actions.bulk(body), () => {
        toast({ text: t("txn.changed", { count: plan.rows.length }) });
        onSaved(plan.rows.map((row) => relabeled(row, edit, catalog)));
        onClose();
      });
    }
  };
  return (
    <Dialog
      title={titles[kind]}
      description={rows.length === 1 ? rows[0]?.description : t("txn.selected", { count: rows.length })}
      testId={DIALOG}
      busy={saving.busy}
      onClose={onClose}
      onSubmit={save}
      actions={(
        <Button type="submit" variant="primary" testId={SAVE} busy={saving.busy} blocked={body === null ? t("txn.label_first") : plan.rows.length === 0 ? t("txn.nothing_changes") : null}>
          {t("txn.change_lines", { count: plan.rows.length })}
        </Button>
      )}
    >
      <EditFields edit={edit} catalog={catalog} subcategories={subcategories.rows} onChange={setEdit} />
      <Alert failure={subcategories.failure} onRetry={subcategories.retry} />
      {body === null ? null : <Effect plan={plan} edit={edit} catalog={catalog} />}
      <Alert failure={saving.failure} />
    </Dialog>
  );
}

const BLANK: Readonly<Record<LabelKind, LabelEdit>> = {
  scope: { kind: "scope", scopeId: "" },
  category: { kind: "category", categoryId: "", subcategoryId: null },
  tags: { kind: "tags", names: [], add: true },
};

/** One line starts from the label it has. Many lines start from none. */
function firstEdit(kind: LabelKind, rows: readonly TxnRow[]): LabelEdit {
  const part = rows.length === 1 ? rows[0]?.allocations[0] : undefined;
  return part === undefined ? BLANK[kind] : {
    scope: { kind: "scope", scopeId: part.scopeId } as const,
    category: { kind: "category", categoryId: part.categoryId, subcategoryId: part.subcategoryId } as const,
    tags: BLANK.tags,
  }[kind];
}

function EditFields({ edit, catalog, subcategories, onChange }: {
  readonly edit: LabelEdit;
  readonly catalog: TxnCatalog;
  readonly subcategories: ReturnType<typeof useSubcategories>["rows"];
  readonly onChange: (edit: LabelEdit) => void;
}) {
  const { t } = useTranslation();
  if (edit.kind === "scope") {
    return <LabelField label={t("txn.scope")} choices={catalog.scopes} value={edit.scopeId} onChange={(scopeId) => { onChange({ ...edit, scopeId }); }} />;
  }
  if (edit.kind === "category") {
    return (
      <>
        <LabelField label={t("txn.category")} choices={catalog.categories} value={edit.categoryId} onChange={(categoryId) => { onChange({ ...edit, categoryId, subcategoryId: null }); }} />
        <LabelField
          label={t("txn.subcategory")}
          empty={t("txn.no_subcategory")}
          choices={subcategories.filter((row) => row.categoryId === edit.categoryId)}
          value={edit.subcategoryId ?? ""}
          onChange={(id) => { onChange({ ...edit, subcategoryId: id === "" ? null : id }); }}
        />
      </>
    );
  }
  return (
    <>
      <ToggleGroup
        label={t("txn.tags_how")}
        value={edit.add ? "add" : "replace"}
        items={[{ id: "add", label: t("txn.tags_add") }, { id: "replace", label: t("txn.tags_replace") }]}
        onChange={(how) => { onChange({ ...edit, add: how === "add" }); }}
      />
      <TagPicker tags={catalog.tags} value={edit.names} onChange={(names) => { onChange({ ...edit, names }); }} />
    </>
  );
}

/** What the button does, and which lines it leaves out. */
function Effect({ plan, edit, catalog }: { readonly plan: BulkPlan; readonly edit: LabelEdit; readonly catalog: TxnCatalog }) {
  const { t } = useTranslation();
  const follow = edit.kind !== "tags" && plan.rows.some((row) => row.linked);
  return (
    <div role="status" className="line-form">
      {edit.kind === "scope" ? <Moves from={plan.from} to={edit.scopeId} catalog={catalog} /> : null}
      {edit.kind === "tags" && !edit.add ? <p>{edit.names.length === 0 ? t("txn.tags_cleared") : t("txn.tags_lost")}</p> : null}
      <LeftOut plan={plan} />
      {follow ? <p className="muted">{t("txn.fees_follow")}</p> : null}
    </div>
  );
}

/** The money that leaves each scope. */
function Moves({ from, to, catalog }: { readonly from: BulkPlan["from"]; readonly to: string; readonly catalog: TxnCatalog }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return from.map((row) => {
    const names = { from: choiceName(catalog.scopes, row.scopeId, locale), to: choiceName(catalog.scopes, to, locale) };
    const lines = `${t("txn.total", { count: row.count })}, ${formatMinor(row.totalMinor, locale, { signed: true })}`;
    return <p key={row.scopeId}>{`${t("txn.scope_move", names)} ${lines}`}</p>;
  });
}

function LeftOut({ plan }: { readonly plan: BulkPlan }) {
  const { t } = useTranslation();
  return (
    <>
      {plan.split === 0 ? null : <p>{t("txn.left_split", { count: plan.split })}</p>}
      {plan.same === 0 ? null : <p>{t("txn.left_same", { count: plan.same })}</p>}
    </>
  );
}
