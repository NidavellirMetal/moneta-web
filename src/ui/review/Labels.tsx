import type { RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCatalog, ScopeChoice } from "../../api/review.ts";
import { reportValue } from "../../app/actions.ts";
import { formatMinor } from "../../domain/format.ts";
import { guessName, type Guess } from "../../domain/guesses.ts";
import { codeLabel, type Labels as LabelChange, type ReviewCard, type ReviewPart } from "../../domain/review.ts";
import { labelsOf } from "../../domain/reviewCard.ts";
import { shortcutsOn } from "../../domain/shortcuts.ts";
import { ScopeTag } from "../kit/Badge.tsx";
import type { ScopeKind } from "../kit/look.ts";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import type { Subcategories } from "../useSubcategories.ts";

const SUBCATEGORY_ERROR = "review-subcategory-error";
const SUBCATEGORY_RETRY = "review-subcategory-retry";

interface LabelsProps {
  readonly card: ReviewCard;
  readonly catalog: ReviewCatalog;
  /** What the model finds likely, to pick with one press. */
  readonly guesses: readonly Guess[];
  readonly subcategories: Subcategories;
  readonly busy: boolean;
  readonly onLabels: (labels: LabelChange) => void;
  readonly category: RefObject<HTMLSelectElement | null>;
}

/** Whose it is first, then what it was. A split shows its parts, and the editor changes them. */
export function Labels(props: LabelsProps) {
  const { card, catalog, guesses, subcategories } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const [part, ...others] = card.parts;
  if (part === undefined || others.length > 0) {
    return (
      <ul data-testid="review-parts">
        {card.parts.map((item, index) => (
          <li key={`${card.id}-${String(index)}`}>{`${labelsOf({ ...card, parts: [item] }, catalog.scopes, catalog.categories, locale)} · ${formatMinor(item.amountMinor, locale)}`}</li>
        ))}
      </ul>
    );
  }
  return (
    <>
      <Scopes {...props} part={part} />
      {guesses.length === 0 ? <Pickers {...props} part={part} label={t("review.what_for")} /> : (
        <fieldset className="review-scopes">
          <legend>{t("review.what_for")}</legend>
          <Suggestions {...props} part={part} />
          <Pickers {...props} part={part} label={t("review.other_category")} />
        </fieldset>
      )}
      <Alert testId={SUBCATEGORY_ERROR} retryTestId={SUBCATEGORY_RETRY} failure={subcategories.failure} onRetry={subcategories.retry} />
    </>
  );
}

type PartProps = LabelsProps & { readonly part: ReviewPart };

function Scopes({ card, catalog, busy, onLabels, part }: PartProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <fieldset className="review-scopes">
      <legend>{t("review.who")}</legend>
      {catalog.scopes.map((scope) => (
        <button
          key={scope.id}
          type="button"
          className="btn"
          data-testid={`review-scope-${scope.code}`}
          aria-pressed={part.scopeCode === scope.code}
          aria-disabled={busy ? true : undefined}
          onClick={() => {
            if (!busy) {
              onLabels({ scopeCode: scope.code });
            }
          }}
        >
          <ScopeTag
            kind={kindOf(catalog.scopes, scope)}
            name={codeLabel(catalog.scopes, scope.code, locale)}
            fallback={card.defaultScope && part.scopeCode === scope.code}
          />
        </button>
      ))}
    </fieldset>
  );
}

/** The best guesses of the model. Picking one confirms nothing. */
function Suggestions({ catalog, guesses, subcategories, busy, onLabels, part }: PartProps) {
  const locale = useLocale();
  const keys = shortcutsOn(localStorage);
  return guesses.map((guess, index) => (
    <button
      key={`${guess.categoryCode}|${guess.subcategoryCode ?? ""}`}
      type="button"
      className="btn"
      data-testid={`review-guess-${String(index)}`}
      aria-pressed={part.categoryCode === guess.categoryCode && part.subcategoryCode === guess.subcategoryCode}
      aria-disabled={busy ? true : undefined}
      onClick={() => {
        if (!busy) {
          onLabels({ categoryCode: guess.categoryCode, subcategoryCode: guess.subcategoryCode });
        }
      }}
    >
      {keys ? <kbd className="review-digit" aria-hidden="true">{index + 1}</kbd> : null}
      {`${guessName(guess, catalog.categories, subcategories.rows, locale)} ${String(guess.percent)}%`}
    </button>
  ));
}

function Pickers(props: PartProps & { readonly label: string }) {
  return (
    <div className="review-pickers">
      <Category {...props} />
      <Subcategory {...props} />
    </div>
  );
}

function Category({ catalog, busy, onLabels, category, part, label }: PartProps & { readonly label: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <label>
      <span>{label}</span>
      <select
        ref={category}
        data-testid="review-category-0"
        disabled={busy}
        value={part.categoryCode}
        onChange={reportValue((code) => { onLabels({ categoryCode: code }); })}
      >
        <option value="">{t("review.none")}</option>
        {catalog.categories.map((choice) => (
          <option key={choice.id} value={choice.code}>{codeLabel(catalog.categories, choice.code, locale)}</option>
        ))}
      </select>
    </label>
  );
}

/** The subcategories of the category, when it has any. */
function Subcategory({ catalog, subcategories, busy, onLabels, part }: PartProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const categoryId = catalog.categories.find((choice) => choice.code === part.categoryCode)?.id;
  const within = subcategories.rows.filter((row) => row.categoryId === categoryId && (row.active !== false || row.code === part.subcategoryCode));
  const chosen = part.subcategoryCode ?? "";
  if (within.length === 0 && chosen === "") {
    return null;
  }
  return (
    <label>
      <span>{t("review.subcategory")}</span>
      <select
        data-testid="review-subcategory"
        disabled={busy}
        value={chosen}
        onChange={reportValue((code) => { onLabels({ subcategoryCode: code === "" ? null : code }); })}
      >
        <option value="">{t("review.none")}</option>
        {chosen === "" || within.some((row) => row.code === chosen) ? null : <option value={chosen}>{chosen}</option>}
        {within.map((row) => <option key={row.id} value={row.code}>{codeLabel(within, row.code, locale)}</option>)}
      </select>
    </label>
  );
}

/** The colour of a scope: the shared one, or the first or second personal one. */
function kindOf(scopes: readonly ScopeChoice[], scope: ScopeChoice): ScopeKind {
  if (scope.kind === "joint") {
    return "joint";
  }
  const personal = scopes.filter((item) => item.kind !== "joint");
  return personal.indexOf(scope) === 0 ? "personal1" : "personal2";
}
