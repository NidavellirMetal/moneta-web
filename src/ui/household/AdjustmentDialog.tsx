import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { HouseholdActions } from "../../api/household.ts";
import { parseMinor, type Locale } from "../../domain/format.ts";
import type { AdjustmentBody, Settlement } from "../../domain/household.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field, MoneyField } from "../kit/Field.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { useMissing } from "../useMissing.ts";

const DIALOG = "joint-adjusting";
const WHO = "joint-adjust-who";
const AMOUNT = "joint-adjust-amount";
const LABEL = "joint-adjust-label";
const DATE = "joint-adjust-date";
const SAVE = "joint-adjust-save";
const NOBODY = "";
const PARTNER = "partner";
const PAYER = "payer";
/** The limit of the engine. */
const LONGEST = 80;

interface Typed {
  readonly who: string;
  readonly amount: string;
  readonly label: string;
  readonly date: string;
}

/**
 * A debt between the two adults that no line shows. The engine adds the amount
 * to what the first one owes, so the form never asks who paid.
 */
export function AdjustmentDialog({ settlement, today, onSave, onSaved, onClose }: {
  readonly settlement: Settlement;
  readonly today: string;
  readonly onSave: HouseholdActions["addAdjustment"];
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const fields = useRef<HTMLDivElement>(null);
  const action = useAction();
  const attempt = useMissing(fields);
  const [typed, setTyped] = useState<Typed>({ who: NOBODY, amount: "", label: "", date: today });
  const set = (patch: Partial<Typed>) => { setTyped((now) => ({ ...now, ...patch })); };
  const { payer, partner } = settlement;
  const body = bodyOf(typed, settlement, locale);
  const missing = (empty: boolean) => attempt.tried > 0 && empty ? t("login.required") : null;
  const save = () => {
    if (attempt.refuse(body === null) || body === null) {
      return;
    }
    action.run(() => onSave(body), () => {
      onClose();
      onSaved();
      toast({ text: t("joint.added") });
    });
  };
  return (
    <Dialog
      title={t("joint.add")}
      description={t("joint.add_text")}
      testId={DIALOG}
      busy={action.busy}
      dirty={typed.who + typed.amount + typed.label !== ""}
      onClose={onClose}
      onSubmit={save}
      actions={<Button variant="primary" type="submit" testId={SAVE} busy={action.busy}>{t("joint.add_save")}</Button>}
    >
      <div ref={fields} className="dialog-fields">
        <Field label={t("joint.who")} error={missing(typed.who === NOBODY)}>
          {(control) => (
            <select {...control} data-testid={WHO} value={typed.who} onChange={(event) => { set({ who: event.currentTarget.value }); }}>
              <option value={NOBODY}>{t("cash.choose")}</option>
              <option value={PARTNER}>{t("joint.debt", { from: partner.name, to: payer.name })}</option>
              <option value={PAYER}>{t("joint.debt", { from: payer.name, to: partner.name })}</option>
            </select>
          )}
        </Field>
        <MoneyField label={t("joint.amount")} error={missing(amountOf(typed.amount, locale) === 0)} text={typed.amount} testId={AMOUNT} onText={(amount) => { set({ amount }); }} />
        <Field label={t("joint.why")} error={missing(typed.label.trim() === "")}>
          {(control) => <input {...control} data-testid={LABEL} maxLength={LONGEST} value={typed.label} onChange={(event) => { set({ label: event.currentTarget.value }); }} />}
        </Field>
        <Field label={t("joint.day")} error={missing(typed.date === "")}>
          {(control) => <input {...control} data-testid={DATE} type="date" value={typed.date} onChange={(event) => { set({ date: event.currentTarget.value }); }} />}
        </Field>
      </div>
      <Alert failure={action.failure} />
    </Dialog>
  );
}

/** Zero for a text that is no amount. The direction is a field of its own, so a minus says nothing. */
function amountOf(text: string, locale: Locale): number {
  const read = parseMinor(text, locale);
  return read.ok ? Math.abs(read.minor) : 0;
}

/** Null while a field is empty. */
function bodyOf(typed: Typed, { payer, partner }: Settlement, locale: Locale): AdjustmentBody | null {
  const amount = amountOf(typed.amount, locale);
  const label = typed.label.trim();
  if (typed.who === NOBODY || amount === 0 || label === "" || typed.date === "") {
    return null;
  }
  const [debtor, creditor] = typed.who === PARTNER ? [partner, payer] : [payer, partner];
  return { entry_date: typed.date, label, amount_minor: amount, payer_member_id: debtor.id, payee_member_id: creditor.id };
}
