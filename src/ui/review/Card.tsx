import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions, ReviewCatalog, ScopeChoice } from "../../api/review.ts";
import type { Failure } from "../../api/outcome.ts";
import { reportValue } from "../../app/actions.ts";
import { formatMinor } from "../../domain/format.ts";
import { canConfirm, codeLabel, type ReviewCard, type ReviewPart } from "../../domain/review.ts";
import { allowedKeys, cardKeys, labelsOf, type CardCommand } from "../../domain/reviewCard.ts";
import type { Change } from "../../domain/reviewMoved.ts";
import { commandFor, shortcutsOn, type Shortcut } from "../../domain/shortcuts.ts";
import { Confidence, ScopeTag } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { CONFIDENCE, type ScopeKind } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { Shortcuts } from "../kit/Shortcuts.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { Duplicate } from "./Duplicate.tsx";
import { sourceLabel } from "./labels.ts";
import { CardSplit } from "./Split.tsx";

const NOTICE = "review-notice";
const KEYS = "review-keys";
const PREVIOUS = "review-prev";
const NEXT = "review-next";
const SPLIT = "review-split";
const DUPLICATE = "review-skip-duplicate";
const NOT_OURS = "review-skip-other";
const REVERT = "review-revert";
const CONFIRM = "review-confirm";

/** Enter does nothing this long after a new card, so a double press registers no unread line. */
export const SETTLE_MS = 250;

interface CardActions {
  readonly onStep: (step: number) => void;
  readonly onLabel: (index: number, field: "scopeCode" | "categoryCode", code: string) => void;
  readonly onParts: (parts: readonly ReviewPart[]) => void;
  readonly onRevert: () => void;
  readonly onConfirm: () => void;
  readonly onSkip: (reason: "duplicate" | "not_ours") => void;
  readonly onUndo: () => void;
}

export interface CardProps extends CardActions {
  readonly card: ReviewCard;
  readonly members: readonly ReviewCard[];
  readonly catalog: ReviewCatalog;
  readonly original: ReviewActions["original"];
  readonly index: number;
  readonly total: number;
  /** The ids of the lines of this list, to know when the card left it. */
  readonly present: readonly string[];
  readonly failure: Failure | null;
  readonly changed: Change | null;
  readonly unsaved: boolean;
  readonly edited: boolean;
  readonly busy: boolean;
}

/** One line on its own, with the keys of the card. */
export function CardView(props: CardProps) {
  const { card, catalog } = props;
  const section = useRef<HTMLElement>(null);
  const category = useRef<HTMLSelectElement>(null);
  const [split, setSplit] = useState<string | null>(null);
  const settled = useSettled(card.id);
  useFocusOnNext(section, card.id, props.present);
  const table = allowedKeys(cardKeys(catalog.scopes.length), shortcutsOn(localStorage));
  const run = (command: CardCommand) => {
    runCommand(command, props, { settled, category, toggleSplit: () => { setSplit(split === card.id ? null : card.id); } });
  };
  return (
    <section
      ref={section}
      className="review-card"
      data-testid="review-card"
      aria-label={card.description}
      tabIndex={-1}
      onKeyDown={(event) => { onKey(event, table, run); }}
    >
      <Head {...props} table={table} />
      <Fees card={card} members={props.members} catalog={catalog} />
      <Warnings {...props} />
      <Labels {...props} category={category} />
      <Why card={card} />
      {split === card.id ? (
        <CardSplit
          key={card.id}
          card={card}
          catalog={catalog}
          onCancel={() => { setSplit(null); }}
          onApply={(parts) => {
            props.onParts(parts);
            setSplit(null);
          }}
        />
      ) : null}
      <Buttons {...props} onSplit={() => { run("split"); }} />
    </section>
  );
}

/** Whether the card has been on screen long enough for Enter. */
function useSettled(id: string): () => boolean {
  const shown = useRef(0);
  useLayoutEffect(() => {
    shown.current = Date.now();
  }, [id]);
  return () => Date.now() - shown.current >= SETTLE_MS;
}

/** After a decision the focus moves to the card that took the place of the decided one. */
function useFocusOnNext(section: RefObject<HTMLElement | null>, id: string, present: readonly string[]): void {
  const before = useRef(id);
  useEffect(() => {
    if (before.current !== id && !present.includes(before.current)) {
      section.current?.focus();
    }
    before.current = id;
  }, [section, id, present]);
}

function Head({ card, index, total, catalog, table }: CardProps & { readonly table: readonly Shortcut<CardCommand>[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const place = t("review.place", { index, total });
  const band = card.band === "" ? "" : t(CONFIDENCE[card.band].key);
  const labels = labelsOf(card, catalog.scopes, catalog.categories, locale);
  return (
    <>
      <div className="review-bar">
        <p data-testid="review-place">{place}</p>
        {card.band === "" ? null : <Confidence band={card.band} />}
        <span className="review-keys">
          <Shortcuts table={table} testId={KEYS} label={(command) => keyLabel(t, command, (at) => t("review.key_scope", { name: codeLabel(catalog.scopes, catalog.scopes[at]?.code ?? "", locale) }))} />
        </span>
      </div>
      <p data-testid="review-description" className="review-title">{card.description}</p>
      <p data-testid="review-date">{card.valueDate}</p>
      <p data-testid="review-amount">{formatMinor(card.amountMinor, locale)}</p>
      <p role="status" className="sr-only" data-testid="review-announce">
        {[place, card.description, formatMinor(card.amountMinor, locale), labels, band].filter((part) => part !== "").join(", ")}
      </p>
    </>
  );
}

type KeyKey =
  | "review.key_confirm"
  | "review.key_category"
  | "review.key_split"
  | "review.key_duplicate"
  | "review.key_not_ours"
  | "review.key_prev"
  | "review.key_next"
  | "review.key_undo";

function keyLabel(t: (key: KeyKey) => string, command: CardCommand, scopeText: (place: number) => string): string {
  const labels: Readonly<Record<string, () => string>> = {
    confirm: () => t("review.key_confirm"),
    category: () => t("review.key_category"),
    split: () => t("review.key_split"),
    duplicate: () => t("review.key_duplicate"),
    not_ours: () => t("review.key_not_ours"),
    prev: () => t("review.key_prev"),
    next: () => t("review.key_next"),
    undo: () => t("review.key_undo"),
  };
  return labels[command]?.() ?? scopeText(Number(command.slice(5)));
}

function Fees({ card, members, catalog }: { readonly card: ReviewCard; readonly members: readonly ReviewCard[]; readonly catalog: ReviewCatalog }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <ul data-testid="review-fees">
      {members.filter((item) => item.id !== card.id).map((item) => (
        <li key={item.id} className="review-fee">
          <span>{item.description}</span>
          <span>{labelsOf(item, catalog.scopes, catalog.categories, locale)}</span>
          <MoneyCell minor={item.amountMinor} />
          <span>{t("review.follows")}</span>
        </li>
      ))}
    </ul>
  );
}

function Warnings({ card, members, catalog, original, changed, unsaved, failure, onSkip }: CardProps) {
  const { t } = useTranslation();
  const [two, setTwo] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      {card.duplicateOf === null || two.has(card.id) ? null : (
        <Duplicate
          key={card.id}
          card={card}
          id={card.duplicateOf}
          original={original}
          onSame={() => { onSkip("duplicate"); }}
          onTwo={() => { setTwo(new Set(two).add(card.id)); }}
        />
      )}
      <MovedNote card={card} members={members} catalog={catalog} change={changed} />
      <Alert testId={NOTICE} failure={failure} />
      {unsaved ? <p data-testid="review-unsaved">{t("review.unsaved")}</p> : null}
    </>
  );
}

/** A proposal that moved under the person: the old labels struck through, the new ones bold. */
function MovedNote({ card, members, catalog, change }: {
  readonly card: ReviewCard;
  readonly members: readonly ReviewCard[];
  readonly catalog: ReviewCatalog;
  readonly change: Change | null;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (change === null || ![card, ...members].some((item) => item.id === change.after.id)) {
    return null;
  }
  const name = change.after.id === card.id ? "" : `${change.after.description}: `;
  const before = labelsOf(change.before, catalog.scopes, catalog.categories, locale);
  const after = labelsOf(change.after, catalog.scopes, catalog.categories, locale);
  let text = <>{t("review.changed")} <s>{before}</s> → <strong>{after}</strong></>;
  if (change.kept) {
    text = <>{t("review.kept")}</>;
  } else if (before === after) {
    text = <>{t("review.only_source")}</>;
  }
  return <p role="alert" data-testid="review-changed">{name}{text}</p>;
}

/** Whose it is first, then what it was. A split shows its parts, and the editor changes them. */
function Labels({ card, catalog, busy, onLabel, category }: CardProps & { readonly category: RefObject<HTMLSelectElement | null> }) {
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
                onLabel(0, "scopeCode", scope.code);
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
      <label>
        <span>{t("review.what_for")}</span>
        <select
          ref={category}
          data-testid="review-category-0"
          disabled={busy}
          value={part.categoryCode}
          onChange={reportValue((code) => { onLabel(0, "categoryCode", code); })}
        >
          <option value="">{t("review.none")}</option>
          {catalog.categories.map((choice) => (
            <option key={choice.id} value={choice.code}>{codeLabel(catalog.categories, choice.code, locale)}</option>
          ))}
        </select>
      </label>
      {part.subcategoryCode === null ? null : <p data-testid="review-subcategory">{t("review.subcategory", { name: part.subcategoryCode })}</p>}
    </>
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

/** Why this proposal, as far as the engine says: where it came from. */
function Why({ card }: { readonly card: ReviewCard }) {
  const { t } = useTranslation();
  const source = card.parts[0]?.source;
  if (card.defaultScope) {
    return <p data-testid="review-default">{t("review.default_scope")}</p>;
  }
  return source === undefined ? null : <p data-testid="review-why">{t("review.why", { source: sourceLabel(t, source) })}</p>;
}

function Buttons({ card, catalog, edited, onStep, onSplit, onSkip, onRevert, onConfirm }: CardProps & { readonly onSplit: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const label = card.parts.length === 1 ? codeLabel(catalog.scopes, card.parts[0]?.scopeCode ?? "", locale) : "";
  return (
    <div className="review-actions">
      <Button variant="quiet" testId={PREVIOUS} onClick={() => { onStep(-1); }}>{t("review.previous")}</Button>
      <Button variant="quiet" testId={NEXT} onClick={() => { onStep(1); }}>{t("review.next")}</Button>
      <Button testId={SPLIT} onClick={onSplit}>{t("review.split")}</Button>
      <Button testId={DUPLICATE} onClick={() => { onSkip("duplicate"); }}>{t("review.skip_duplicate")}</Button>
      <Button testId={NOT_OURS} onClick={() => { onSkip("not_ours"); }}>{t("review.skip_not_ours")}</Button>
      {edited ? <Button testId={REVERT} onClick={onRevert}>{t("review.revert")}</Button> : null}
      <Button variant="primary" testId={CONFIRM} blocked={canConfirm(card) ? null : t("review.hold")} onClick={onConfirm}>
        {card.parts.length > 1 ? t("review.confirm_split") : t("review.confirm_as", { scope: label })}
      </Button>
    </div>
  );
}

function onKey(event: KeyboardEvent, table: readonly Shortcut<CardCommand>[], run: (command: CardCommand) => void): void {
  if (event.repeat && event.key === "Enter") {
    /* A held Enter would press a focused button again, on a line not yet read. */
    event.preventDefault();
  }
  const command = commandFor(table, event.nativeEvent);
  if (command !== null) {
    event.preventDefault();
    run(command);
  }
}

function runCommand(
  command: CardCommand,
  props: CardProps,
  local: { readonly settled: () => boolean; readonly category: RefObject<HTMLSelectElement | null>; readonly toggleSplit: () => void },
): void {
  const { card, catalog } = props;
  const commands: Readonly<Record<string, () => void>> = {
    confirm: () => {
      if (local.settled() && canConfirm(card)) {
        props.onConfirm();
      }
    },
    category: () => { local.category.current?.focus(); },
    split: local.toggleSplit,
    duplicate: () => { props.onSkip("duplicate"); },
    not_ours: () => { props.onSkip("not_ours"); },
    prev: () => { props.onStep(-1); },
    next: () => { props.onStep(1); },
    undo: props.onUndo,
  };
  const act = commands[command];
  if (act !== undefined) {
    act();
    return;
  }
  const scope = catalog.scopes[Number(command.slice(5))];
  if (scope !== undefined && card.parts.length === 1) {
    props.onLabel(0, "scopeCode", scope.code);
  }
}
