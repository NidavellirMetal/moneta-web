/** The corrections of one visit, to offer a rule after two equal ones. Pure. */

import type { ReviewCard } from "./review.ts";

/** The labels a person chose in the place of the proposed ones. */
export interface Correction {
  readonly scopeCode: string;
  readonly categoryCode: string;
  readonly subcategoryCode: string | null;
}

/** The new labels of a line, or null when nothing changed. A split does not count. */
export function correctionOf(proposed: ReviewCard, confirmed: ReviewCard): Correction | null {
  const [before, ...moreBefore] = proposed.parts;
  const [after, ...moreAfter] = confirmed.parts;
  if (before === undefined || after === undefined || moreBefore.length > 0 || moreAfter.length > 0) {
    return null;
  }
  const same = before.scopeCode === after.scopeCode
    && before.categoryCode === after.categoryCode
    && before.subcategoryCode === after.subcategoryCode;
  return same ? null : { scopeCode: after.scopeCode, categoryCode: after.categoryCode, subcategoryCode: after.subcategoryCode };
}

/** Corrections are equal for one merchant, one sign, and the same new labels. */
export function correctionKey(merchant: string, amountMinor: number, correction: Correction): string {
  return JSON.stringify([merchant, Math.sign(amountMinor), correction.scopeCode, correction.categoryCode, correction.subcategoryCode]);
}
