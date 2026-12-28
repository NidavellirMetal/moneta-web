import { useId, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { ExtraActions } from "../api/extra.ts";
import { preventThen } from "../app/actions.ts";
import { cashEntry, type CashBody, type CashCatalog, type CodedChoice } from "../domain/extra.ts";
import { formatDay, formatMinor, parseMinor, type Locale } from "../domain/format.ts";
import { labelText } from "../domain/txnRead.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { Field, MoneyField } from "./kit/Field.tsx";
import { useToast } from "./kit/Toast.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { useAction } from "./remote.ts";
import { Alert } from "./Remote.tsx";
import { useMissing } from "./useMissing.ts";

const FORM = "cash-form";
const AMOUNT = "cash-amount";
const DESCRIPTION = "cash-description";
const DATE = "cash-date";
const ACCOUNT = "cash-account";
const SCOPE = "cash-scope";
const CATEGORY = "cash-category";
const SAVE = "cash-save";
const SAVE_ERROR = "cash-save-error";
const NO_ACCOUNT = "cash-no-account";
const AGAIN = "cash-again";
const DUPLICATE = "duplicate_line";
const BLANK = "";
/** The limit of the engine. */
const LONGEST = 500;

interface Typed {
  readonly amount: string;
  readonly description: string;
  readonly date: string;
  readonly accountId: string;
  readonly scopeCode: string;
  readonly categoryCode: string;
}

interface CashFormProps {
  readonly catalog: CashCatalog;
  /** Today as `YYYY-MM-DD`. */
  readonly today: string;
  readonly onSave: ExtraActions["saveCash"];
  readonly onSaved: () => void;
}

/** A cash expense. Saving it is the confirmation. Without a cash account there is nothing to fill in. */
export function CashForm(props: CashFormProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{t("cash.new")}</h2>
      {props.catalog.accounts.length === 0 ? <p data-testid={NO_ACCOUNT}>{t("cash.no_account")}</p> : <Fields {...props} />}
    </section>
  );
}

function Fields({ catalog, today, onSave, onSaved }: CashFormProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const form = useRef<HTMLFormElement>(null);
  const { accounts } = catalog;
  const [typed, setTyped] = useState<Typed>(() => blank(accounts, today));
  const set = (patch: Partial<Typed>) => { setTyped((now) => ({ ...now, ...patch })); };
  const body = bodyOf(typed, accounts, locale);
  const saving = useSaving({ body, form, onSave, done: () => {
    // What was typed while the save ran belongs to the next expense.
    setTyped((now) => ({
      ...now,
      amount: now.amount === typed.amount ? BLANK : now.amount,
      description: now.description === typed.description ? BLANK : now.description,
    }));
    onSaved();
  } });
  const missing = (empty: boolean) => saving.tried && empty ? t("login.required") : null;
  return (
    <>
      <form ref={form} data-testid={FORM} className="cash-form" noValidate onSubmit={preventThen(() => { saving.save(false); })}>
        <MoneyField label={t("cash.amount")} error={missing(minorOf(typed.amount, locale) === 0)} text={typed.amount} testId={AMOUNT} onText={(amount) => { set({ amount }); }} />
        <Field label={t("cash.description")} error={missing(typed.description.trim() === "")}>
          {(control) => <input {...control} data-testid={DESCRIPTION} maxLength={LONGEST} value={typed.description} onChange={(event) => { set({ description: event.currentTarget.value }); }} />}
        </Field>
        <Choice label={t("cash.category")} testId={CATEGORY} choices={named(catalog.categories, locale)} value={typed.categoryCode} error={missing(typed.categoryCode === "")} onChoose={(categoryCode) => { set({ categoryCode }); }} />
        <Choice label={t("cash.scope")} testId={SCOPE} choices={named(catalog.scopes, locale)} value={typed.scopeCode} error={missing(typed.scopeCode === "")} onChoose={(scopeCode) => { set({ scopeCode }); }} />
        <Field label={t("cash.date")} error={missing(typed.date === "")}>
          {(control) => <input {...control} data-testid={DATE} type="date" value={typed.date} onChange={(event) => { set({ date: event.currentTarget.value }); }} />}
        </Field>
        {accounts.length === 1 ? null : <Choice label={t("cash.account")} testId={ACCOUNT} choices={accounts} value={typed.accountId} error={missing(typed.accountId === "")} onChoose={(accountId) => { set({ accountId }); }} />}
        <Alert testId={SAVE_ERROR} failure={saving.asking ? null : saving.failure} />
        <div className="actions"><Button variant="primary" type="submit" testId={SAVE} busy={saving.busy}>{t("cash.save")}</Button></div>
      </form>
      {saving.asking && body !== null ? <Again body={body} busy={saving.busy} onClose={saving.stop} onSave={() => { saving.save(true); }} /> : null}
    </>
  );
}

/** One account is no choice. A scope and a category are, so they start empty. */
function blank(accounts: CashCatalog["accounts"], today: string): Typed {
  const [first] = accounts;
  return {
    amount: BLANK,
    description: BLANK,
    date: today,
    accountId: accounts.length === 1 && first !== undefined ? first.id : BLANK,
    scopeCode: BLANK,
    categoryCode: BLANK,
  };
}

function minorOf(text: string, locale: Locale): number {
  const read = parseMinor(text, locale);
  return read.ok ? read.minor : 0;
}

function bodyOf(typed: Typed, accounts: CashCatalog["accounts"], locale: Locale): CashBody | null {
  const currency = accounts.find((item) => item.id === typed.accountId)?.currency ?? BLANK;
  return cashEntry({ ...typed, amountMinor: minorOf(typed.amount, locale), currency });
}

/** Refuse an incomplete form at its first empty field, and start the next expense at the amount. */
function useSaving({ body, form, onSave, done }: {
  readonly body: CashBody | null;
  readonly form: RefObject<HTMLFormElement | null>;
  readonly onSave: ExtraActions["saveCash"];
  readonly done: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const action = useAction();
  const attempt = useMissing(form);
  const [asking, setAsking] = useState(false);
  const save = (again: boolean) => {
    if (attempt.refuse(body === null) || body === null) {
      return;
    }
    action.run(() => onSave(body, again), () => {
      attempt.forget();
      setAsking(false);
      done();
      toast({ text: t("cash.saved") });
      /* A question that closes gives the focus back to its button first. */
      setTimeout(() => { form.current?.querySelector("input")?.focus(); }, 0);
    }, (failure) => { setAsking(failure.code === DUPLICATE); });
  };
  return { save, tried: attempt.tried > 0, asking, stop: () => { setAsking(false); }, busy: action.busy, failure: action.failure };
}

interface Named {
  readonly id: string;
  readonly name: string;
}

function named(choices: readonly CodedChoice[], locale: Locale): readonly Named[] {
  return choices.map(({ code, label }) => ({ id: code, name: labelText(label, locale) }));
}

function Choice({ label, testId, choices, value, error, onChoose }: {
  readonly label: string;
  readonly testId: string;
  readonly choices: readonly Named[];
  readonly value: string;
  readonly error: string | null;
  readonly onChoose: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label} error={error}>
      {(control) => (
        <select {...control} data-testid={testId} value={value} onChange={(event) => { onChoose(event.currentTarget.value); }}>
          <option value={BLANK}>{t("cash.choose")}</option>
          {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
    </Field>
  );
}

/** Two equal purchases on one day are possible, and so is a line that was typed twice. */
function Again({ body, busy, onClose, onSave }: {
  readonly body: CashBody;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSave: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <Dialog
      title={t("cash.again_title")}
      description={t("cash.again_text")}
      testId={AGAIN}
      busy={busy}
      onClose={onClose}
      actions={<Button variant="primary" busy={busy} onClick={onSave}>{t("cash.again")}</Button>}
    >
      <p>{[formatDay(body.value_date, locale), body.description, formatMinor(body.amount_minor, locale)].join(" · ")}</p>
    </Dialog>
  );
}
