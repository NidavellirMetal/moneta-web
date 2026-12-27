import { chosenCards, groupIds, withGroupLabel, type ReviewCard } from "../../domain/review.ts";
import type { Listed } from "../../domain/reviewQueue.ts";
import { isEdited, type Desk } from "./decisions.ts";

/** Keep a label the person chose as a draft of the line and of its fees. */
export function editLabel(desk: Desk, card: ReviewCard, index: number, field: "scopeCode" | "categoryCode", code: string): void {
  for (const changed of withGroupLabel(desk.list.cards, card, index, field, code)) {
    desk.queue.apply({ type: "edit", card: changed });
  }
  desk.setChanged(null);
}

/** True when the line or one of its fees differs from what the engine holds. */
export function editedGroup(list: Listed, card: ReviewCard): boolean {
  return chosenCards(list.cards, new Set(groupIds(list.cards, card.id))).some((item) => isEdited(list, item));
}
