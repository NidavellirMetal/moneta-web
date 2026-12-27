import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions, ReviewCatalog } from "../../api/review.ts";
import type { Failure } from "../../api/outcome.ts";
import { formatMinor } from "../../domain/format.ts";
import { canConfirm, codeLabel, type Labels as LabelChange, type ReviewCard, type ReviewPart } from "../../domain/review.ts";
import { guessName } from "../../domain/guesses.ts";
import { allowedKeys, cardKeys, labelsOf, type CardCommand } from "../../domain/reviewCard.ts";
import type { Change } from "../../domain/reviewMoved.ts";
import { commandFor, shortcutsOn, type Shortcut } from "../../domain/shortcuts.ts";
import { Confidence } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { CONFIDENCE } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { Shortcuts } from "../kit/Shortcuts.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { useSubcategories, type Subcategories } from "../useSubcategories.ts";
import { Duplicate } from "./Duplicate.tsx";
import { Labels } from "./Labels.tsx";
import { CardSplit } from "./Split.tsx";
import { Why } from "./Why.tsx";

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
  readonly onLabels: (labels: LabelChange) => void;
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
  readonly actions: Pick<ReviewActions, "original" | "subcategories">;
  readonly index: number;
  readonly total: number;
  /** The ids of the lines of this list, to know when the card left it. */
  readonly present: readonly string[];
  readonly failure: Failure | null;
  readonly changed: Change | null;
  readonly unsaved: boolean;
  readonly edited: boolean;
  readonly busy: boolean;
  readonly onNavigate: (path: string) => void;
}

/** One line on its own, with the keys of the card. */
export function CardView(props: CardProps) {
  const { card, catalog } = props;
  const section = useRef<HTMLElement>(null);
  const category = useRef<HTMLSelectElement>(null);
  const [split, setSplit] = useState<string | null>(null);
  const settled = useSettled(card.id);
  useFocusOnNext(section, card.id, props.present);
  const guesses = card.parts.length === 1 ? card.why?.guesses ?? [] : [];
  const subcategories = useSubcategories(props.actions, categoryIds(card, catalog));
  const table = allowedKeys(cardKeys(catalog.scopes.length, guesses.length), shortcutsOn(localStorage));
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
      <Head {...props} table={table} subcategories={subcategories} />
      <Fees card={card} members={props.members} catalog={catalog} />
      <Warnings {...props} />
      <Labels {...props} category={category} guesses={guesses} subcategories={subcategories} />
      <Why card={card} edited={props.edited} onNavigate={props.onNavigate} />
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

/** The categories whose subcategories the card names. */
function categoryIds(card: ReviewCard, catalog: ReviewCatalog): readonly string[] {
  const codes = new Set([...card.parts, ...card.why?.guesses ?? []].map((item) => item.categoryCode));
  return catalog.categories.filter((choice) => codes.has(choice.code)).map((choice) => choice.id);
}

function Head({ card, index, total, catalog, table, subcategories }: CardProps & {
  readonly table: readonly Shortcut<CardCommand>[];
  readonly subcategories: Subcategories;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const place = t("review.place", { index, total });
  const band = card.band === "" ? "" : t(CONFIDENCE[card.band].key);
  const labels = labelsOf(card, catalog.scopes, catalog.categories, locale);
  const account = catalog.accounts.get(card.batchId ?? "") ?? "";
  return (
    <>
      <div className="review-bar">
        <p data-testid="review-place">{place}</p>
        {card.band === "" ? null : <Confidence band={card.band} />}
        <span className="review-keys">
          <Shortcuts table={table} testId={KEYS} label={(command) => keyLabel(t, command, {
            scope: (at) => codeLabel(catalog.scopes, catalog.scopes[at]?.code ?? "", locale),
            guess: (at) => {
              const guess = card.why?.guesses[at];
              return guess === undefined ? "" : guessName(guess, catalog.categories, subcategories.rows, locale);
            },
          })} />
        </span>
      </div>
      <p data-testid="review-description" className="review-title">{card.description}</p>
      <p data-testid="review-date">{account === "" ? card.valueDate : `${card.valueDate} · ${account}`}</p>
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

function keyLabel(
  t: { (key: KeyKey): string; (key: "review.key_scope" | "review.key_pick", values: { readonly name: string }): string },
  command: CardCommand,
  names: { readonly scope: (place: number) => string; readonly guess: (place: number) => string },
): string {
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
  const picked = placeOf(command, "pick");
  return labels[command]?.() ?? (picked === null
    ? t("review.key_scope", { name: names.scope(placeOf(command, "scope") ?? 0) })
    : t("review.key_pick", { name: names.guess(picked) }));
}

/** The place in a command such as `scope2`, or null. */
function placeOf(command: CardCommand, name: "pick" | "scope"): number | null {
  return command.startsWith(name) ? Number(command.slice(name.length)) : null;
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

function Warnings({ card, members, catalog, actions, changed, unsaved, failure, onSkip }: CardProps) {
  const { t } = useTranslation();
  const [two, setTwo] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      {card.duplicateOf === null || two.has(card.id) ? null : (
        <Duplicate
          key={card.id}
          card={card}
          id={card.duplicateOf}
          original={actions.original}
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

function Buttons({ card, catalog, edited, onStep, onSplit, onSkip, onRevert, onConfirm }: CardProps & { readonly onSplit: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const label = card.parts.length === 1 ? codeLabel(catalog.scopes, card.parts[0]?.scopeCode ?? "", locale) : "";
  return (
    <div className="review-foot">
      <div className="review-actions">
        <Button variant="quiet" testId={PREVIOUS} onClick={() => { onStep(-1); }}>{t("review.previous")}</Button>
        <Button variant="quiet" testId={NEXT} onClick={() => { onStep(1); }}>{t("review.next")}</Button>
        <Button testId={SPLIT} onClick={onSplit}>{t("review.split")}</Button>
        <Button testId={DUPLICATE} onClick={() => { onSkip("duplicate"); }}>{t("review.skip_duplicate")}</Button>
        <Button testId={NOT_OURS} onClick={() => { onSkip("not_ours"); }}>{t("review.skip_not_ours")}</Button>
        {edited ? <Button testId={REVERT} onClick={onRevert}>{t("review.revert")}</Button> : null}
      </div>
      <div className="review-confirm">
        <Button variant="primary" testId={CONFIRM} blocked={canConfirm(card) ? null : t("review.hold")} onClick={onConfirm}>
          {card.parts.length > 1 ? t("review.confirm_split") : t("review.confirm_as", { scope: label })}
        </Button>
      </div>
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
  const labels = pickedLabels(command, card, catalog);
  if (labels !== null && card.parts.length === 1 && !props.busy) {
    props.onLabels(labels);
  }
}

/** The labels behind a key of a suggestion or of a scope. */
function pickedLabels(command: CardCommand, card: ReviewCard, catalog: ReviewCatalog): LabelChange | null {
  const scope = catalog.scopes[placeOf(command, "scope") ?? -1];
  const guess = card.why?.guesses[placeOf(command, "pick") ?? -1];
  if (guess !== undefined) {
    return { categoryCode: guess.categoryCode, subcategoryCode: guess.subcategoryCode };
  }
  return scope === undefined ? null : { scopeCode: scope.code };
}
