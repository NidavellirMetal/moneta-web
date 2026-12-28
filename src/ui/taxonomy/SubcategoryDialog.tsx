import { useState } from "react";
import { useTranslation } from "react-i18next";

import { codeFor, labelBody, type TaxCategory, type TaxSubcategory } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { useLocale } from "../kit/useLocale.ts";
import { SaveDialog } from "../SaveDialog.tsx";
import { LabelFields } from "./LabelFields.tsx";
import type { OverProps } from "./props.ts";

const DIALOG = "subcategory";

/** Add a subcategory, or rename one. Its code stays, because rules and templates name it. */
export function SubcategoryDialog({ category, row, tree, actions, onSaved, onClose }: OverProps & {
  readonly category: TaxCategory;
  readonly row: TaxSubcategory | null;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const before = row?.label ?? { pt: "", en: "" };
  const [label, setLabel] = useState(before);
  const code = codeFor(label.pt, new Set(tree.subcategories.filter((item) => item.categoryId === category.id).map((item) => item.code)));
  return (
    <SaveDialog
      title={row === null ? t("tax.new_sub_in", { name: labelText(category.label, locale) }) : t("tax.edit_name", { name: labelText(row.label, locale) })}
      testId={DIALOG}
      dirty={label.pt !== before.pt || label.en !== before.en}
      body={labelBody(label.pt, label.en)}
      done={row === null ? t("tax.sub_added") : t("tax.sub_saved")}
      onSave={(body) => row === null ? actions.createSubcategory(category.id, code, body) : actions.saveSubcategory(row.id, row.code, body)}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => <LabelFields label={label} need={need} onChange={setLabel} />}
    </SaveDialog>
  );
}
