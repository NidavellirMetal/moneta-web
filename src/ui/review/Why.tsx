import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCard } from "../../domain/review.ts";
import type { ProposalWhy } from "../../domain/reviewWhy.ts";
import { openLink } from "../kit/links.ts";
import { sourceLabel } from "./labels.ts";

/** One sentence on why the engine proposed these labels, and a hint about splits. */
export function Why({ card, edited, onNavigate }: {
  readonly card: ReviewCard;
  /** The person changed the labels, so the reason is theirs. */
  readonly edited: boolean;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const why = card.why ?? null;
  return (
    <>
      {edited || why?.step === "manual" ? <Sentence>{t("review.why_manual")}</Sentence> : <Reason card={card} why={why} onNavigate={onNavigate} />}
      {card.splitHint === true && card.parts.length === 1 ? <p data-testid="review-split-hint">{t("review.split_hint")}</p> : null}
    </>
  );
}

function Reason({ card, why, onNavigate }: {
  readonly card: ReviewCard;
  readonly why: ProposalWhy | null;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  if (card.defaultScope) {
    return <p data-testid="review-default">{t("review.why_none")}</p>;
  }
  if (why?.step === "rule" && why.rule !== null) {
    return <Sentence>{t("review.why_rule")} <a href={`/rules/${why.rule.id}`} onClick={openLink(onNavigate)}>{why.rule.name}</a></Sentence>;
  }
  const told = why === null ? null : textOf(t, why);
  return told === null ? <Source card={card} /> : <Sentence>{told}</Sentence>;
}

/** What is known without an explanation: where the labels came from. */
function Source({ card }: { readonly card: ReviewCard }) {
  const { t } = useTranslation();
  const source = card.parts[0]?.source;
  return source === undefined ? null : <Sentence>{t("review.why", { source: sourceLabel(t, source) })}</Sentence>;
}

/** The reason in words, or null when the engine kept too little to say it. */
function textOf(t: TFunction, why: ProposalWhy): string | null {
  switch (why.step) {
    case "history":
      return why.history === null ? null : t("review.why_history", { same: why.history.same, total: why.history.total });
    case "model":
      return why.percent === null ? null : t("review.why_model", { percent: why.percent });
    case "linker":
      return linkText(t, why.linker);
    default:
      return null;
  }
}

function linkText(t: TFunction, linker: string): string | null {
  switch (linker) {
    case "fx_fee":
    case "refund":
      return t("review.why_purchase");
    case "card_settlement":
      return t("review.why_settlement");
    case "cash_withdrawal":
      return t("review.why_withdrawal");
    default:
      return null;
  }
}

function Sentence({ children }: { readonly children: ReactNode }) {
  return <p data-testid="review-why">{children}</p>;
}
