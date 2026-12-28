import { useReducer, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCatalog } from "../../api/review.ts";
import { formatMinor, parseMinor } from "../../domain/format.ts";
import { codeLabel, type ReviewCard, type ReviewPart } from "../../domain/review.ts";
import { partsOf, splitOf } from "../../domain/reviewCard.ts";
import { reduceSplit, remainder, signedLike, type SplitEvent, type SplitRow } from "../../domain/split.ts";
import type { CodedChoice } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { MoneyInput } from "../MoneyInput.tsx";

const FORM = "review-split-form";
const ADD = "review-split-add";
const EQUAL = "review-split-equal";
const APPLY = "review-split-apply";
const CANCEL = "review-split-cancel";

/** Split the proposal of a line into parts. It changes the draft only. */
export function CardSplit({ card, catalog, onApply, onCancel }: {
  readonly card: ReviewCard;
  readonly catalog: ReviewCatalog;
  readonly onApply: (parts: readonly ReviewPart[]) => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [state, apply] = useReducer(reduceSplit, card, splitOf);
  /** Typed amounts by row. A row without one shows its number. */
  const [typed, setTyped] = useState<ReadonlyMap<string, string>>(new Map());
  const left = remainder(state.total, state.rows.map((row) => row.amountMinor));
  const unread = state.rows.some((row) => !parseMinor(typed.get(row.key) ?? "0", locale).ok);
  const complete = left === 0 && state.rows.every((row) => row.scopeId !== "" && row.categoryId !== "" && signedLike(state.total, row.amountMinor));
  const change = (event: SplitEvent) => {
    if (event.type === "equal") {
      setTyped(new Map());
    }
    apply(event);
  };
  const amount = (row: SplitRow, text: string) => {
    setTyped(new Map(typed).set(row.key, text));
    const read = parseMinor(text, locale);
    if (read.ok) {
      apply({ type: "amount", key: row.key, amountMinor: read.minor });
    }
  };
  return (
    <fieldset data-testid={FORM} className="review-split">
      <legend>{t("review.split")}</legend>
      {state.rows.map((row, index) => (
        <div key={row.key} className="review-bar">
          <label>
            <span>{t("review.split_amount", { index: index + 1 })}</span>
            <MoneyInput
              locale={locale}
              testId={`review-split-amount-${String(index)}`}
              text={typed.get(row.key) ?? formatMinor(row.amountMinor, locale)}
              onText={(text) => { amount(row, text); }}
            />
          </label>
          <Choice testId={`review-split-scope-${String(index)}`} label={t("review.column_scope")} choices={catalog.scopes} value={row.scopeId} onChange={(scopeId) => { change({ type: "scope", key: row.key, scopeId }); }} />
          <Choice testId={`review-split-category-${String(index)}`} label={t("review.column_category")} choices={catalog.categories} value={row.categoryId} onChange={(categoryId) => { change({ type: "category", key: row.key, categoryId }); }} />
          {state.rows.length > 1 ? (
            <Button variant="quiet" testId={`review-split-remove-${String(index)}`} onClick={() => { change({ type: "remove", key: row.key }); }}>{t("review.split_remove")}</Button>
          ) : null}
        </div>
      ))}
      <p data-testid="review-split-left">{t("review.split_left", { amount: formatMinor(left, locale) })}</p>
      <div className="review-bar">
        <Button testId={ADD} onClick={() => { change({ type: "add" }); }}>{t("review.split_add")}</Button>
        <Button testId={EQUAL} onClick={() => { change({ type: "equal" }); }}>{t("review.split_equal")}</Button>
        <Button variant="quiet" testId={CANCEL} onClick={onCancel}>{t("review.split_cancel")}</Button>
        <Button testId={APPLY} blocked={unread ? t("txn.fix_numbers") : complete ? null : t("review.hold")} onClick={() => { onApply(partsOf(card, state.rows)); }}>{t("review.split_apply")}</Button>
      </div>
    </fieldset>
  );
}

function Choice({ testId, label, choices, value, onChange }: {
  readonly testId: string;
  readonly label: string;
  readonly choices: readonly CodedChoice[];
  readonly value: string;
  readonly onChange: (code: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <label>
      <span>{label}</span>
      <select data-testid={testId} value={value} onChange={(event) => { onChange(event.target.value); }}>
        <option value="">{t("review.none")}</option>
        {choices.map((choice) => <option key={choice.id} value={choice.code}>{codeLabel(choices, choice.code, locale)}</option>)}
      </select>
    </label>
  );
}
