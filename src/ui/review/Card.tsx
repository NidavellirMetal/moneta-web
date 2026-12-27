import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import type { Failure } from "../../api/outcome.ts";
import { reportValue } from "../../app/actions.ts";
import { formatMinor, type Locale } from "../../domain/format.ts";
import { canConfirm, codeLabel, reviewCommand, type ReviewCard } from "../../domain/review.ts";
import type { CodedChoice } from "../../domain/txnRead.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { Alert } from "../Remote.tsx";

const NOTICE = "review-notice";

/** One line on its own, with the keys of the card. */
export function CardView({
  card,
  members,
  scopes,
  categories,
  locale,
  place,
  failure,
  changed,
  unsaved,
  busy,
  onStep,
  onLabel,
  onConfirm,
  onSkip,
}: {
  readonly card: ReviewCard;
  readonly members: readonly ReviewCard[];
  readonly scopes: readonly CodedChoice[];
  readonly categories: readonly CodedChoice[];
  readonly locale: Locale;
  readonly place: string;
  readonly failure: Failure | null;
  readonly changed: boolean;
  readonly unsaved: boolean;
  readonly busy: boolean;
  readonly onStep: (step: number) => void;
  readonly onLabel: (index: number, field: "scopeCode" | "categoryCode", code: string) => void;
  readonly onConfirm: () => void;
  readonly onSkip: (reason: "duplicate" | "not_ours") => void;
}) {
  const { t } = useTranslation();
  const ready = canConfirm(card);
  const label = card.parts.length === 1 ? codeLabel(scopes, card.parts[0]?.scopeCode ?? "", locale) : "";
  return (
    <section
      data-testid="review-card"
      tabIndex={-1}
      onKeyDown={(event) => { onKey(event, onStep, onConfirm, onSkip); }}
    >
      <p data-testid="review-place">{place}</p>
      <p data-testid="review-description">{card.description}</p>
      <p data-testid="review-date">{card.valueDate}</p>
      <p data-testid="review-amount">{formatMinor(card.amountMinor, locale)}</p>
      <Marks card={card} changed={changed} unsaved={unsaved} failure={failure} />
      <ul data-testid="review-fees">
        {members.filter((item) => item.id !== card.id).map((item) => (
          <li key={item.id} className="review-fee">
            <span>{item.description}</span>
            <span>{item.parts.map((part) => `${codeLabel(scopes, part.scopeCode, locale)} · ${codeLabel(categories, part.categoryCode, locale)}`).join(", ")}</span>
            <MoneyCell minor={item.amountMinor} />
          </li>
        ))}
      </ul>
      {card.parts.map((part, index) => (
        <div key={`${card.id}-${String(index)}`}>
          <label>
            <span>{t("review.column_scope")}</span>
            <select
              data-testid={`review-scope-${String(index)}`}
              disabled={busy}
              value={part.scopeCode}
              onChange={reportValue((scopeCode) => { onLabel(index, "scopeCode", scopeCode); })}
            >
              <option value="">{t("review.none")}</option>
              {scopes.map((scope) => (
                <option key={scope.id} value={scope.code}>{codeLabel(scopes, scope.code, locale)}</option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("review.column_category")}</span>
            <select
              data-testid={`review-category-${String(index)}`}
              disabled={busy}
              value={part.categoryCode}
              onChange={reportValue((categoryCode) => { onLabel(index, "categoryCode", categoryCode); })}
            >
              <option value="">{t("review.none")}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.code}>{codeLabel(categories, category.code, locale)}</option>
              ))}
            </select>
          </label>
        </div>
      ))}
      {ready ? null : <p data-testid="review-hold">{t("review.hold")}</p>}
      <button data-testid="review-prev" type="button" onClick={() => { onStep(-1); }}>{t("review.previous")}</button>
      <button data-testid="review-next" type="button" onClick={() => { onStep(1); }}>{t("review.next")}</button>
      <button data-testid="review-skip-duplicate" type="button" onClick={() => { onSkip("duplicate"); }}>{t("review.skip_duplicate")}</button>
      <button data-testid="review-skip-other" type="button" onClick={() => { onSkip("not_ours"); }}>{t("review.skip_not_ours")}</button>
      <button data-testid="review-confirm" type="button" disabled={!ready} onClick={onConfirm}>
        {card.parts.length > 1 ? t("review.confirm_split") : t("review.confirm_as", { scope: label })}
      </button>
    </section>
  );
}

function Marks({
  card,
  changed,
  unsaved,
  failure,
}: {
  readonly card: ReviewCard;
  readonly changed: boolean;
  readonly unsaved: boolean;
  readonly failure: Failure | null;
}) {
  const { t } = useTranslation();
  return (
    <>
      {card.defaultScope ? <p data-testid="review-default">{t("review.default_scope")}</p> : null}
      {card.duplicateOf === null ? null : <p data-testid="review-duplicate">{t("review.duplicate")}</p>}
      {changed ? <p data-testid="review-changed">{t("review.changed")}</p> : null}
      <Alert testId={NOTICE} failure={failure} />
      {unsaved ? <p data-testid="review-unsaved">{t("review.unsaved")}</p> : null}
    </>
  );
}

function onKey(
  event: KeyboardEvent,
  onStep: (step: number) => void,
  onConfirm: () => void,
  onSkip: (reason: "duplicate" | "not_ours") => void,
): void {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  if (event.repeat) {
    holdEnter(event);
    return;
  }
  const tag = event.target instanceof HTMLElement ? event.target.tagName : "";
  runCommand(reviewCommand(event.key, tag), onStep, onConfirm, onSkip);
}

/** A held Enter would press a focused button again, on a line not yet read. */
function holdEnter(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
  }
}

function runCommand(
  command: ReturnType<typeof reviewCommand>,
  onStep: (step: number) => void,
  onConfirm: () => void,
  onSkip: (reason: "duplicate" | "not_ours") => void,
): void {
  if (command === "next" || command === "prev") {
    onStep(command === "next" ? 1 : -1);
    return;
  }
  if (command === "confirm") {
    onConfirm();
    return;
  }
  if (command === "duplicate" || command === "not_ours") {
    onSkip(command);
  }
}
