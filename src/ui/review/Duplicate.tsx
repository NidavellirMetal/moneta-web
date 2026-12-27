import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions } from "../../api/review.ts";
import { formatMinor } from "../../domain/format.ts";
import type { ReviewCard } from "../../domain/review.ts";
import type { TxnDetail } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { useLoad } from "../remote.ts";

const BOX = "review-duplicate";
const ERROR = "review-duplicate-error";
const RETRY = "review-duplicate-retry";
const SAME = "review-same";
const TWO = "review-two";

/**
 * A line that may repeat a registered one, both side by side with what differs in
 * bold. `onTwo` only removes the warning; it decides nothing.
 */
export function Duplicate({ card, id, original, onSame, onTwo }: {
  readonly card: ReviewCard;
  /** The registered line. */
  readonly id: string;
  readonly original: ReviewActions["original"];
  readonly onSame: () => void;
  readonly onTwo: () => void;
}) {
  const { t } = useTranslation();
  const load = useLoad(useCallback(() => original(id), [original, id]));
  return (
    <div data-testid={BOX} className="review-duplicate">
      <p>{t("review.duplicate")}</p>
      <Alert testId={ERROR} retryTestId={RETRY} failure={load.failure} onRetry={load.reload} />
      {load.value === null ? null : <Sides card={card} registered={load.value} />}
      <div className="review-actions">
        <Button testId={SAME} onClick={onSame}>{t("review.same")}</Button>
        <Button testId={TWO} onClick={onTwo}>{t("review.two")}</Button>
      </div>
    </div>
  );
}

function Sides({ card, registered }: { readonly card: ReviewCard; readonly registered: TxnDetail }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const rows = [
    { id: "description", header: t("review.column_description"), mine: card.description, theirs: registered.description },
    { id: "date", header: t("review.column_date"), mine: card.valueDate, theirs: registered.valueDate },
    { id: "amount", header: t("review.column_amount"), mine: formatMinor(card.amountMinor, locale), theirs: formatMinor(registered.amountMinor, locale) },
  ];
  return (
    <table className="review-compare">
      <thead>
        <tr><td /><th scope="col">{t("review.this_line")}</th><th scope="col">{t("review.registered_line")}</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">{row.header}</th>
            <td>{row.mine === row.theirs ? row.mine : <strong>{row.mine}</strong>}</td>
            <td>{row.mine === row.theirs ? row.theirs : <strong>{row.theirs}</strong>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
