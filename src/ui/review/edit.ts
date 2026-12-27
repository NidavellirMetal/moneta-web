import { chosenCards, groupIds, withLabels, withParts, type Labels, type ReviewCard, type ReviewPart } from "../../domain/review.ts";
import type { Listed } from "../../domain/reviewQueue.ts";
import { isEdited, type Desk } from "./decisions.ts";

/** Keep labels the person chose for the one part of a line. */
export function editLabels(desk: Desk, card: ReviewCard, labels: Labels): void {
  editParts(desk, card, withLabels(card.parts, 0, labels));
}

/** Keep parts the person chose as a draft of the line and of its fees. */
export function editParts(desk: Desk, card: ReviewCard, parts: readonly ReviewPart[]): void {
  for (const changed of withParts(desk.list.cards, card, parts)) {
    desk.queue.apply({ type: "edit", card: changed });
  }
  desk.setChanged(null);
}

/** True when the line or one of its fees differs from what the engine holds. */
export function editedGroup(list: Listed, card: ReviewCard): boolean {
  return chosenCards(list.cards, new Set(groupIds(list.cards, card.id))).some((item) => isEdited(list, item));
}
