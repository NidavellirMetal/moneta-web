import { useTranslation } from "react-i18next";

import type { TaxCategory, TaxSubcategory } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { useLocale } from "../kit/useLocale.ts";
import { RetireDialog } from "../RetireDialog.tsx";
import type { OverProps } from "./props.ts";

const DIALOG = "tax-archiving";

/** Stop offering a category or a subcategory. Its lines keep it. */
export function ArchiveDialog({ category, row, actions, onSaved, onClose }: OverProps & {
  readonly category: TaxCategory;
  /** Null archives the category. */
  readonly row: TaxSubcategory | null;
}) {
  const { t } = useTranslation();
  const name = labelText((row ?? category).label, useLocale());
  return (
    <RetireDialog
      title={t("tax.archive_name", { name })}
      description={t("tax.archive_text")}
      testId={DIALOG}
      act={t("tax.archive")}
      actWithRules={t("tax.archive_rules")}
      using={t("tax.rules_using")}
      done={t("tax.archive_done")}
      onRetire={(disableRules) => row === null ? actions.keepCategory(category.id, false, disableRules) : actions.keepSubcategory(row, false, disableRules)}
      onRetired={onSaved}
      onClose={onClose}
    />
  );
}
