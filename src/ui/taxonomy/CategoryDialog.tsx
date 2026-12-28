import { useState } from "react";
import { useTranslation } from "react-i18next";

import { budgetsFor, CATEGORY_KINDS, codeFor, labelBody, nextSort, parseSort, type BudgetClass, type CategoryKind, type TaxCategory } from "../../domain/taxonomy.ts";
import { labelText, type Bilingual } from "../../domain/txnRead.ts";
import { SelectField, TextField } from "../kit/Inputs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { SaveDialog } from "../SaveDialog.tsx";
import { LabelFields } from "./LabelFields.tsx";
import type { OverProps } from "./props.ts";
import { useNames } from "./useNames.ts";

const DIALOG = "category";
const KIND = "category-kind";
const BUDGET = "category-budget";
const SORT = "category-sort";

interface Draft {
  readonly label: Bilingual;
  readonly kind: CategoryKind;
  readonly budget: BudgetClass;
  readonly sort: string;
}

/** Add a category, or change one. The kind and the code stay as they were made. */
export function CategoryDialog({ category, tree, actions, onSaved, onClose }: OverProps & { readonly category: TaxCategory | null }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { kinds, budgets } = useNames();
  const before = draftOf(category, tree.categories);
  const [draft, setDraft] = useState(before);
  const set = (patch: Partial<Draft>) => { setDraft((now) => ({ ...now, ...patch })); };
  const { kind, budget } = draft;
  const label = labelBody(draft.label.pt, draft.label.en);
  const sort = parseSort(draft.sort);
  const classes = budgetsFor(kind);
  const code = codeFor(draft.label.pt, new Set(tree.categories.map((row) => row.code)));
  return (
    <SaveDialog
      title={category === null ? t("tax.new") : t("tax.edit_name", { name: labelText(category.label, locale) })}
      testId={DIALOG}
      dirty={JSON.stringify(draft) !== JSON.stringify(before)}
      body={label === null || sort === null ? null : { label, budget, sort }}
      done={category === null ? t("tax.added") : t("tax.saved")}
      onSave={(body) => category === null ? actions.createCategory({ ...body, code, kind }) : actions.saveCategory({ ...body, id: category.id })}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => (
        <>
          <LabelFields label={draft.label} need={need} onChange={(next) => { set({ label: next }); }} />
          {category === null ? (
            <SelectField
              label={t("tax.kind")}
              testId={KIND}
              value={kind}
              options={CATEGORY_KINDS.map((id) => ({ id, name: kinds[id] }))}
              onPick={(next) => { set({ kind: next, budget: next === "expense" ? "discretionary" : "none" }); }}
            />
          ) : null}
          {classes.length < 2 ? null : (
            <SelectField label={t("tax.budget")} testId={BUDGET} value={budget} options={classes.map((id) => ({ id, name: budgets[id] }))} onPick={(next) => { set({ budget: next }); }} />
          )}
          <TextField label={t("tax.sort")} help={t("tax.sort_help")} testId={SORT} value={draft.sort} error={need(sort === null, t("tax.sort_wrong"))} onText={(next) => { set({ sort: next }); }} />
        </>
      )}
    </SaveDialog>
  );
}

function draftOf(category: TaxCategory | null, all: readonly TaxCategory[]): Draft {
  return category === null
    ? { label: { pt: "", en: "" }, kind: "expense", budget: "discretionary", sort: String(nextSort(all)) }
    : { label: category.label, kind: category.kind, budget: category.budget, sort: String(category.sort) };
}
