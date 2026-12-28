import { useTranslation } from "react-i18next";

import type { BudgetClass, CategoryKind, TagKind } from "../../domain/taxonomy.ts";

interface Names {
  readonly kinds: Readonly<Record<CategoryKind, string>>;
  readonly budgets: Readonly<Record<BudgetClass, string>>;
  readonly tags: Readonly<Record<TagKind, string>>;
}

/** The names of the kinds that the engine keeps as codes. */
export function useNames(): Names {
  const { t } = useTranslation();
  return {
    kinds: {
      expense: t("tax.kind_expense"),
      income: t("tax.kind_income"),
      transfer: t("tax.kind_transfer"),
      investment: t("tax.kind_investment"),
      settlement: t("tax.kind_settlement"),
      withdrawal: t("tax.kind_withdrawal"),
    },
    budgets: { fixed: t("tax.fixed"), discretionary: t("tax.discretionary"), none: t("tax.budget_none") },
    tags: { trip: t("tax.tag_trip"), event: t("tax.tag_event"), project: t("tax.tag_project"), person: t("tax.tag_person"), other: t("tax.tag_misc") },
  };
}
