import { useTranslation } from "react-i18next";

import type { ReviewCatalog } from "../../api/review.ts";
import { canConfirm, codeLabel, type ReviewCard } from "../../domain/review.ts";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";

const PREVIOUS = "review-prev";
const NEXT = "review-next";
const SPLIT = "review-split";
const DUPLICATE = "review-skip-duplicate";
const NOT_OURS = "review-skip-other";
const REVERT = "review-revert";
const CONFIRM = "review-confirm";

interface ButtonsProps {
  readonly card: ReviewCard;
  readonly catalog: ReviewCatalog;
  readonly edited: boolean;
  readonly onStep: (step: number) => void;
  readonly onSplit: () => void;
  readonly onSkip: (reason: "duplicate" | "not_ours") => void;
  readonly onRevert: () => void;
  readonly onConfirm: () => void;
}

/**
 * What a person can do with the card. On a phone the confirm and the way to the
 * other cards stay in a bar at the edge, and the rest is one press further.
 */
export function Buttons(props: ButtonsProps) {
  const { t } = useTranslation();
  const wide = useMedia(WIDE);
  if (wide) {
    return (
      <div className="review-foot">
        <div className="review-actions">
          <Button variant="quiet" testId={PREVIOUS} onClick={() => { props.onStep(-1); }}>{t("review.previous")}</Button>
          <Button variant="quiet" testId={NEXT} onClick={() => { props.onStep(1); }}>{t("review.next")}</Button>
          <Others {...props} />
        </div>
        <Confirm {...props} />
      </div>
    );
  }
  return (
    <>
      <details key={props.card.id} className="review-more">
        <summary>{t("review.more")}</summary>
        <div className="review-actions"><Others {...props} /></div>
      </details>
      <div className="review-stick">
        <Button testId={PREVIOUS} aria-label={t("review.previous")} onClick={() => { props.onStep(-1); }}><Icon name="back" /></Button>
        <Button testId={NEXT} aria-label={t("review.next")} onClick={() => { props.onStep(1); }}><Icon name="forward" /></Button>
        <Confirm {...props} />
      </div>
    </>
  );
}

function Others({ edited, onSplit, onSkip, onRevert }: ButtonsProps) {
  const { t } = useTranslation();
  return (
    <>
      <Button testId={SPLIT} onClick={onSplit}>{t("review.split")}</Button>
      <Button testId={DUPLICATE} onClick={() => { onSkip("duplicate"); }}>{t("review.skip_duplicate")}</Button>
      <Button testId={NOT_OURS} onClick={() => { onSkip("not_ours"); }}>{t("review.skip_not_ours")}</Button>
      {edited ? <Button testId={REVERT} onClick={onRevert}>{t("review.revert")}</Button> : null}
    </>
  );
}

function Confirm({ card, catalog, onConfirm }: ButtonsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const label = card.parts.length === 1 ? codeLabel(catalog.scopes, card.parts[0]?.scopeCode ?? "", locale) : "";
  return (
    <div className="review-confirm">
      <Button variant="primary" testId={CONFIRM} blocked={canConfirm(card) ? null : t("review.hold")} onClick={onConfirm}>
        {card.parts.length > 1 ? t("review.confirm_split") : t("review.confirm_as", { scope: label })}
      </Button>
    </div>
  );
}
