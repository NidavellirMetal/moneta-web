import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import { formatDay, formatMinor, type Locale } from "../../domain/format.ts";
import { codeLabel } from "../../domain/review.ts";
import { parseAction, type Action } from "../../domain/ruleAction.ts";
import { ruleSentence } from "../../domain/ruleSentence.ts";
import { labelText, type Subcategory } from "../../domain/txnRead.ts";
import { useLocale } from "../kit/useLocale.ts";
import { isKind, KINDS, memberName } from "../txn/labels.ts";
import { useSubcategories } from "../useSubcategories.ts";

export const FIELD_TEXT = {
  description: "rule.field_description",
  merchant: "rule.field_merchant",
  account: "rule.field_account",
  account_kind: "rule.field_account_kind",
  txn_type: "rule.field_txn_type",
  amount: "rule.field_amount",
  original_currency: "rule.field_currency",
  day_of_month: "rule.field_day",
  value_date: "rule.field_date",
  sign: "rule.field_sign",
} as const;

export const OP_TEXT = {
  contains: "rule.op_contains",
  equals: "rule.op_equals",
  starts_with: "rule.op_starts_with",
  ends_with: "rule.op_ends_with",
  regex: "rule.op_regex",
  in: "rule.op_is",
  eq: "rule.op_equals",
  lt: "rule.op_lt",
  lte: "rule.op_lte",
  gt: "rule.op_gt",
  gte: "rule.op_gte",
  between: "rule.op_between",
  is: "rule.op_is",
} as const;

export const SIGNS = ["debit", "credit"] as const;

export const SIGN_TEXT = { debit: "rule.debit", credit: "rule.credit" } as const;

const ACCOUNT_KIND = {
  checking: "rule.kind_checking",
  credit_card: "rule.kind_credit_card",
  cash: "rule.kind_cash",
  investment: "rule.kind_investment",
  external: "rule.kind_external",
} as const;

/** Conditions that read as one text and not as a field, a comparison, and a value. */
const WHOLE: Readonly<Record<string, "rule.is_debit" | "rule.is_credit" | "rule.has_currency" | "rule.no_currency">> = {
  "sign is debit": "rule.is_debit",
  "sign is credit": "rule.is_credit",
  "original_currency is_set": "rule.has_currency",
  "original_currency is_not_set": "rule.no_currency",
};

export interface Sentences {
  /** The condition, without a capital, for a sentence such as "Quando …". */
  readonly when: (match: unknown) => string;
  /** What the rule does with a line, or an empty text for an action that is not known here. */
  readonly does: (action: unknown) => string;
}

/** The sentences of these rules. The subcategories that they name are read for it. */
export function useSentences(names: Pick<NameActions, "subcategories">, catalog: RuleCatalog, actions: readonly unknown[]): Sentences {
  const { t } = useTranslation();
  const locale = useLocale();
  const subcategories = useSubcategories(names, actions.map((action) => categoryId(parseAction(action), catalog))).rows;
  const words = {
    and: t("rule.and"),
    or: t("rule.or"),
    not: (text: string) => t("rule.not", { text }),
    clause: (field: string, op: string, value: unknown) => clause(t, locale, catalog, field, op, value),
  };
  return {
    when: (match) => ruleSentence(match, words),
    does: (action) => doing(t, locale, catalog, subcategories, parseAction(action)),
  };
}

/** The first letter as a capital, for a sentence that stands alone. */
export function capital(text: string, locale: Locale): string {
  const [first = "", ...rest] = text;
  return `${first.toLocaleUpperCase(locale)}${rest.join("")}`;
}

/** The category whose subcategories an action needs. */
function categoryId(action: Action | null, catalog: RuleCatalog): string {
  if (action?.type !== "classify" || action.subcategory === null) {
    return "";
  }
  return catalog.categories.find((row) => row.code === action.category)?.id ?? "";
}

function clause(t: TFunction, locale: Locale, catalog: RuleCatalog, field: string, op: string, value: unknown): string {
  const whole = WHOLE[[field, op, typeof value === "string" ? value : ""].join(" ").trim()];
  if (whole !== undefined) {
    return t(whole);
  }
  return t("rule.clause", {
    field: keyOf(FIELD_TEXT, field) ? t(FIELD_TEXT[field]).toLocaleLowerCase(locale) : field,
    op: keyOf(OP_TEXT, op) ? t(OP_TEXT[op]) : op,
    value: valueText(t, locale, catalog, field, value),
  });
}

function keyOf<Keys extends object>(texts: Keys, value: string): value is keyof Keys & string {
  return Object.hasOwn(texts, value);
}

function valueText(t: TFunction, locale: Locale, catalog: RuleCatalog, field: string, value: unknown): string {
  const one = (item: unknown) => itemText(t, locale, catalog, field, item);
  if (!Array.isArray(value)) {
    return one(value);
  }
  const between = field === "amount" || field === "day_of_month" || field === "value_date";
  return new Intl.ListFormat(locale, { type: between ? "conjunction" : "disjunction" }).format(value.map(one));
}

/** The fields whose value is not its own name. */
const ITEM: Readonly<Record<string, (text: string, t: TFunction, locale: Locale, catalog: RuleCatalog) => string>> = {
  description: (text, t) => t("rule.quoted", { text }),
  merchant: (text, t) => t("rule.quoted", { text }),
  account: (text, _t, _locale, catalog) => catalog.accounts.find((account) => account.id === text)?.name ?? text,
  account_kind: (text, t) => keyOf(ACCOUNT_KIND, text) ? t(ACCOUNT_KIND[text]) : text,
  txn_type: (text, t) => isKind(text) ? t(KINDS[text]) : text,
  value_date: (text, _t, locale) => formatDay(text, locale),
};

function itemText(t: TFunction, locale: Locale, catalog: RuleCatalog, field: string, item: unknown): string {
  if (typeof item === "number") {
    return field === "amount" ? formatMinor(item, locale) : String(item);
  }
  const text = typeof item === "string" ? item : "";
  return ITEM[field]?.(text, t, locale, catalog) ?? text;
}

function doing(t: TFunction, locale: Locale, catalog: RuleCatalog, subcategories: readonly Subcategory[], action: Action | null): string {
  if (action === null) {
    return "";
  }
  if (action.type === "split") {
    const { templateId } = action;
    return t("rule.does_split", { name: catalog.templates.find((row) => row.id === templateId)?.name ?? templateId });
  }
  const tags = new Intl.ListFormat(locale).format(action.tags);
  if (action.type === "tag") {
    return t("rule.does_tag", { tags });
  }
  const person = memberName(catalog, action.beneficiaryId);
  return [
    labelPath(action, catalog, subcategories, locale),
    person === null ? "" : t("rule.does_person", { name: person }),
    tags === "" ? "" : t("rule.does_tags", { tags }),
  ].filter((part) => part !== "").join(" · ");
}

/** The scope, the category, and the subcategory. Without a scope the line gets the one of its account. */
function labelPath(action: Action & { readonly type: "classify" }, catalog: RuleCatalog, subcategories: readonly Subcategory[], locale: Locale): string {
  const { scope, category, subcategory } = action;
  return [
    scope === "" ? "" : codeLabel(catalog.scopes, scope, locale),
    codeLabel(catalog.categories, category, locale),
    subcategoryName(subcategory, category, catalog, subcategories, locale),
  ].filter((label) => label !== "").join(" › ");
}

/** Two categories can have a subcategory with the same code. */
function subcategoryName(code: string | null, category: string, catalog: RuleCatalog, rows: readonly Subcategory[], locale: Locale): string {
  if (code === null) {
    return "";
  }
  const owner = catalog.categories.find((row) => row.code === category)?.id;
  const found = rows.find((row) => row.code === code && row.categoryId === owner);
  return found === undefined ? code : labelText(found.label, locale);
}
