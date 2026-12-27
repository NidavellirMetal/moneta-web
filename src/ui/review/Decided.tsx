import { useTranslation } from "react-i18next";

import type { ReviewCard } from "../../domain/review.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";

/** A line decided in this visit. */
export interface Entry {
  readonly id: string;
  readonly name: string;
  /** What it was registered as, or why it left. */
  readonly labels: string;
  /** The registered line, to open it. Null for a line put aside. */
  readonly txnId: string | null;
  /** The rows put aside, to restore them. Empty for a registered line. */
  readonly aside: readonly string[];
}

/** What comes after the card on screen. */
export function Upcoming({ cards }: { readonly cards: readonly ReviewCard[] }) {
  const { t } = useTranslation();
  if (cards.length === 0) {
    return null;
  }
  return (
    <section data-testid="review-upcoming" aria-labelledby="review-upcoming">
      <h2 id="review-upcoming">{t("review.upcoming")}</h2>
      <ul>
        {cards.map((card) => (
          <li key={card.id}><span>{card.description}</span> <MoneyCell minor={card.amountMinor} /></li>
        ))}
      </ul>
    </section>
  );
}

/** Every line decided in this visit, newest first. A confirmation has no undo, so it can only be opened. */
export function Decided({ entries, onRestore, onNavigate }: {
  readonly entries: readonly Entry[];
  readonly onRestore: (entry: Entry) => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  if (entries.length === 0) {
    return null;
  }
  return (
    <section data-testid="review-decided" aria-labelledby="review-decided">
      <h2 id="review-decided">{t("review.decided")}</h2>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id}>
            <span>{`${entry.name}: ${entry.labels}`}</span>{" "}
            {entry.txnId === null ? null : (
              <ButtonLink variant="quiet" testId={`review-change-${entry.id}`} href={`/transactions/${entry.txnId}`} onNavigate={onNavigate}>{t("review.change")}</ButtonLink>
            )}
            {entry.aside.length === 0 ? null : (
              <Button variant="quiet" testId={`review-undo-${entry.id}`} onClick={() => { onRestore(entry); }}>{t("review.restore")}</Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
