import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions, ReviewCatalog } from "../../api/review.ts";
import { isFailure } from "../../api/outcome.ts";
import { correctionKey, correctionOf, type Correction } from "../../domain/corrections.ts";
import { codeLabel, type ReviewCard } from "../../domain/review.ts";
import { holdProposal } from "../../domain/workbench.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { useAction } from "../remote.ts";

const EDITOR = "/rules/new";
const OFFER = "review-rule-offer";
const CREATE = "review-rule-create";
const LATER = "review-rule-later";
const DIALOG = "review-rule-dialog";
const SAVE = "review-rule-save";
const OPEN = "review-rule-editor";
const ERROR = "review-rule-error";

/** Two equal corrections of one merchant. `txnId` is the registered line the rule is drafted from. */
interface Offer {
  readonly merchant: string;
  readonly correction: Correction;
  readonly txnId: string;
}

export interface Offers {
  readonly offer: Offer | null;
  /** Count a confirmation. `proposed` is the line as the engine first sent it. */
  readonly note: (proposed: ReviewCard | undefined, confirmed: ReviewCard, txnIds: readonly string[]) => void;
  /** Stay quiet about this merchant for the rest of the visit. */
  readonly dismiss: () => void;
}

/** The merchant is the one the engine gives the registered line. */
export function useOffers(original: ReviewActions["original"]): Offers {
  const counts = useRef(new Map<string, number>());
  const quiet = useRef(new Set<string>());
  const [offer, setOffer] = useState<Offer | null>(null);
  const count = async (correction: Correction, amountMinor: number, txnId: string) => {
    const line = await original(txnId);
    if (isFailure(line) || line.merchantKey === "" || quiet.current.has(line.merchantKey)) {
      return;
    }
    const key = correctionKey(line.merchantKey, amountMinor, correction);
    const times = (counts.current.get(key) ?? 0) + 1;
    counts.current.set(key, times);
    if (times === 2) {
      setOffer({ merchant: line.merchantKey, correction, txnId });
    }
  };
  return {
    offer,
    note: (proposed, confirmed, txnIds) => {
      const correction = proposed === undefined ? null : correctionOf(proposed, confirmed);
      const [txnId] = txnIds;
      if (correction !== null && txnId !== undefined) {
        void count(correction, confirmed.amountMinor, txnId);
      }
    },
    dismiss: () => {
      if (offer !== null) {
        quiet.current.add(offer.merchant);
      }
      setOffer(null);
    },
  };
}

interface Draft {
  readonly match: Record<string, unknown>;
  readonly action: Record<string, unknown>;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {};
}

/** The engine's draft, with the labels the person chose. */
function draftOf(value: unknown, correction: Correction): Draft {
  const body = record(value);
  return {
    match: record(body.match),
    action: { ...record(body.action), type: "classify", scope_code: correction.scopeCode, category_code: correction.categoryCode },
  };
}

/** A band under the card. It takes no focus, so Enter still confirms. */
export function RuleOffer({ offers, actions, catalog, onSaved, onNavigate }: {
  readonly offers: Offers;
  readonly actions: ReviewActions;
  readonly catalog: ReviewCatalog;
  readonly onSaved: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { offer } = offers;
  if (offer === null) {
    return null;
  }
  const labels = `${codeLabel(catalog.scopes, offer.correction.scopeCode, locale)} · ${codeLabel(catalog.categories, offer.correction.categoryCode, locale)}`;
  return (
    <div data-testid={OFFER} role="status">
      <p>{t("review.rule_offer", { merchant: offer.merchant, labels })}</p>
      <div className="review-bar">
        <Button testId={CREATE} onClick={() => { setOpen(true); }}>{t("review.rule_create")}</Button>
        <Button variant="quiet" testId={LATER} onClick={offers.dismiss}>{t("review.rule_later")}</Button>
      </div>
      {open ? (
        <RuleDialog
          offer={offer}
          labels={labels}
          actions={actions}
          onClose={() => { setOpen(false); }}
          onSaved={() => {
            setOpen(false);
            offers.dismiss();
            onSaved();
          }}
          onNavigate={onNavigate}
        />
      ) : null}
    </div>
  );
}

function RuleDialog({ offer, labels, actions, onClose, onSaved, onNavigate }: {
  readonly offer: Offer;
  readonly labels: string;
  readonly actions: ReviewActions;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [name, setName] = useState(offer.merchant);
  const writing = useAction(offer.txnId);
  const drafted = (then: (draft: Draft) => void) => {
    writing.run(() => actions.ruleFrom(offer.txnId), ({ draft }) => { then(draftOf(draft, offer.correction)); });
  };
  const save = () => {
    writing.run(
      async () => {
        const prefilled = await actions.ruleFrom(offer.txnId);
        if (isFailure(prefilled)) {
          return prefilled;
        }
        const draft = draftOf(prefilled.draft, offer.correction);
        return actions.createRule({ name, description: "", groupId: "", enabled: true, note: "", ...draft, version: null, ruleId: null });
      },
      () => {
        toast({ text: t("review.rule_saved") });
        onSaved();
      },
    );
  };
  return (
    <Dialog
      title={t("review.rule_title")}
      description={t("review.rule_action", { labels })}
      busy={writing.busy}
      testId={DIALOG}
      onClose={onClose}
      onSubmit={save}
      actions={(
        <>
          <Button testId={OPEN} onClick={() => { drafted((draft) => { holdProposal(draft); onNavigate(EDITOR); }); }}>{t("review.rule_editor")}</Button>
          <Button type="submit" variant="primary" testId={SAVE} busy={writing.busy} blocked={name.trim() === "" ? t("review.rule_name_needed") : null}>
            {t("review.rule_save")}
          </Button>
        </>
      )}
    >
      <label>
        <span>{t("review.rule_name")}</span>
        <input data-testid="review-rule-name" value={name} onChange={(event) => { setName(event.target.value); }} />
      </label>
      <Alert testId={ERROR} failure={writing.failure} />
    </Dialog>
  );
}
