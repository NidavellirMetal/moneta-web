import { useCallback } from "react";

import type { ReportActions } from "../../api/reports.ts";
import type { Locale } from "../../domain/format.ts";
import type { ReportQuery } from "../../domain/reports.ts";
import { labelText, type CodedChoice, type TxnCatalog } from "../../domain/txnRead.ts";
import { useLocale } from "../kit/useLocale.ts";
import { useLoad, type Load } from "../remote.ts";
import { useSubcategories } from "../useSubcategories.ts";

/** What a trend can be about, under one heading. The heading is empty for a plain list. */
export interface SeriesGroup {
  readonly name: string;
  readonly options: readonly { readonly key: string; readonly name: string }[];
}

export interface SeriesChoice {
  readonly groups: readonly SeriesGroup[];
  /** The catalogue, or why it did not load. */
  readonly catalog: Load<TxnCatalog>;
}

/** The names that the engine knows for a dimension. A merchant has no list, so it is written. */
export function useSeries(actions: ReportActions, dimension: ReportQuery["dimension"]): SeriesChoice {
  const locale = useLocale();
  const catalog = useLoad(useCallback(() => actions.catalog(), [actions]));
  const categories = catalog.value?.categories ?? [];
  const subcategories = useSubcategories(actions, dimension === "subcategory" ? categories.map(({ id }) => id) : []);
  if (dimension === "subcategory") {
    return {
      catalog,
      groups: categories
        .map((category) => ({ name: nameOf(category, locale), options: coded(subcategories.rows.filter((row) => row.categoryId === category.id), locale) }))
        .filter((group) => group.options.length > 0),
    };
  }
  return { catalog, groups: catalog.value === null ? [] : [{ name: "", options: plainOptions(catalog.value, dimension, locale) }] };
}

function plainOptions(catalog: TxnCatalog, dimension: ReportQuery["dimension"], locale: Locale): SeriesGroup["options"] {
  if (dimension === "category") {
    return coded(catalog.categories, locale);
  }
  if (dimension === "tag") {
    return catalog.tags.map(({ name }) => ({ key: name, name }));
  }
  return (catalog.members ?? []).map(({ id, name }) => ({ key: id, name }));
}

function coded(choices: readonly CodedChoice[], locale: Locale): SeriesGroup["options"] {
  return choices.map((choice) => ({ key: choice.code, name: nameOf(choice, locale) }));
}

function nameOf(choice: CodedChoice, locale: Locale): string {
  return labelText(choice.label, locale) || choice.code;
}
