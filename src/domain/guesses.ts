/** What the model finds most likely for a line. Pure. */

import type { Locale } from "./format.ts";
import { labelText, type CodedChoice, type Subcategory } from "./txnRead.ts";

/** A category, with a subcategory when the model learned one, and how sure it is. */
export interface Guess {
  readonly categoryCode: string;
  readonly subcategoryCode: string | null;
  readonly percent: number;
}

/** A label of the model is `category|subcategory`. The engine writes `*` when the model learned no subcategory. */
export function guessOf(rank: { readonly code: string; readonly percent: number }): Guess {
  const [categoryCode = "", subcategoryCode = ""] = rank.code.split("|");
  return { categoryCode, subcategoryCode: ["", "*"].includes(subcategoryCode) ? null : subcategoryCode, percent: rank.percent };
}

/** `Lazer › Cinema`. A code stands in for a name that is not read yet. */
export function guessName(
  guess: Pick<Guess, "categoryCode" | "subcategoryCode">,
  categories: readonly CodedChoice[],
  subcategories: readonly Subcategory[],
  locale: Locale,
): string {
  const category = categories.find((choice) => choice.code === guess.categoryCode);
  const within = subcategories.filter((choice) => choice.categoryId === category?.id);
  return [nameOf(categories, guess.categoryCode, locale), ...(guess.subcategoryCode === null ? [] : [nameOf(within, guess.subcategoryCode, locale)])].join(" › ");
}

function nameOf(choices: readonly CodedChoice[], code: string, locale: Locale): string {
  const found = choices.find((choice) => choice.code === code);
  return found === undefined ? code : labelText(found.label, locale);
}
