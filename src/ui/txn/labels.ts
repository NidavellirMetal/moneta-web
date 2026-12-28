import type { Locale } from "../../domain/format.ts";
import { labelText, type CodedChoice, type TxnCatalog, type TxnPart, type TxnRow } from "../../domain/txnRead.ts";

/** The types of a line, in the order of the filter. */
export const KINDS = {
  purchase: "txn.kind_purchase",
  direct_debit: "txn.kind_direct_debit",
  bill_payment: "txn.kind_bill_payment",
  withdrawal: "txn.kind_withdrawal",
  transfer_out: "txn.kind_transfer_out",
  transfer_in: "txn.kind_transfer_in",
  refund: "txn.kind_refund",
  fee: "txn.kind_fee",
  fx_fee: "txn.kind_fx_fee",
  tax: "txn.kind_tax",
  social_security: "txn.kind_social_security",
  investment: "txn.kind_investment",
  other: "txn.kind_misc",
} as const;

export const KIND_IDS = Object.keys(KINDS) as (keyof typeof KINDS)[];

export function isKind(value: string): value is keyof typeof KINDS {
  return Object.hasOwn(KINDS, value);
}

/** The labels a person can choose: the active ones, and the one that is already there. */
export function offered<Label extends CodedChoice>(choices: readonly Label[], current: string | null, by: "id" | "code" = "id"): readonly Label[] {
  return choices.filter((choice) => choice.active !== false || choice[by] === current);
}

/** The name of a label by its id. An id that is not in the list stays as it is. */
export function choiceName(choices: readonly CodedChoice[], id: string, locale: Locale): string {
  const found = choices.find((choice) => choice.id === id);
  return found === undefined ? id : labelText(found.label, locale);
}

function names(parts: readonly TxnPart[], name: (part: TxnPart) => string): string {
  return [...new Set(parts.map(name))].join(", ");
}

/** The scopes of a line, each one once. */
export function scopeNames(row: TxnRow, catalog: TxnCatalog, locale: Locale): string {
  return names(row.allocations, (part) => choiceName(catalog.scopes, part.scopeId, locale));
}

/** The categories of a line, each one once. */
export function categoryNames(row: TxnRow, catalog: TxnCatalog, locale: Locale): string {
  return names(row.allocations, (part) => choiceName(catalog.categories, part.categoryId, locale));
}

/** The person of the engine by name, or null for an id that has none. */
export function personName(catalog: TxnCatalog, id: string): string | null {
  return catalog.users?.find((user) => user.id === id)?.name ?? null;
}

/** The member of the household by name, or the id for one that is not in the list. Null without a person. */
export function memberName(catalog: TxnCatalog, id: string | null): string | null {
  return catalog.members?.find((member) => member.id === id)?.name ?? id;
}
