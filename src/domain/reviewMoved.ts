/** What changed in the lines a person was looking at, after they were read again. Pure. */

import { sameDraft, type ReviewCard } from "./review.ts";

/** A line whose proposal the engine changed under the person. */
export interface Change {
  readonly before: ReviewCard;
  readonly after: ReviewCard;
  /** The person had chosen their own labels, which stay on the screen. */
  readonly kept: boolean;
}

/** The lines of `ids` that now have another proposal, and the ones that are no longer in the list. */
export function movedSince(
  stored: readonly ReviewCard[],
  fresh: readonly ReviewCard[],
  ids: readonly string[],
): { readonly changed: readonly ReviewCard[]; readonly gone: readonly string[] } {
  const now = new Map(fresh.map((card) => [card.id, card]));
  const before = new Map(stored.map((card) => [card.id, card]));
  return {
    changed: ids.flatMap((id) => {
      const next = now.get(id);
      return next === undefined || next.hash === before.get(id)?.hash ? [] : [next];
    }),
    gone: ids.filter((id) => !now.has(id)),
  };
}

/**
 * What to show for a proposal that moved. `mine` is the line on screen and
 * `engine` the proposal the person was shown; they differ after an edit.
 */
export function changeOf(engine: ReviewCard, mine: ReviewCard, after: ReviewCard): Change {
  return { before: engine, after, kept: !sameDraft({ ...mine, hash: engine.hash }, engine) };
}
