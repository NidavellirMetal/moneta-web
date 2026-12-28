import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { SettingsActions } from "../../api/settings.ts";
import { isoDate } from "../../domain/extra.ts";
import { formatDay, formatMinor, parseMinor, type Locale } from "../../domain/format.ts";
import { newestFirst, parseMonths, withIncome, type Income } from "../../domain/settings.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { MoneyField } from "../kit/Field.tsx";
import { TextField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { SaveDialog } from "../SaveDialog.tsx";

const PREFIX = "incomes";
const LIST = "incomes-list";
const NEW = "incomes-new";
const FAILED = "incomes-remove-error";
const DIALOG = "income";
const LABEL = "income-label";
const AMOUNT = "income-amount";
const MONTHS = "income-months";
const DAY = "income-day";
/** The limits of the engine. */
const LONGEST = 80;
const DAYS = { first: "2000-01-01", last: "2100-12-31" };

type Open = { readonly income: Income | null } | null;

/** What the reports compare the spending of a year with. The engine keeps the whole list at once. */
export function Incomes({ actions, now }: { readonly actions: SettingsActions; readonly now: Date }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const loaded = useLoad(useCallback(() => actions.incomes(), [actions]));
  const what = t("set.incomes_what");
  const rows = loaded.value;
  /** The next change starts from this list, so it does not wait for another read. */
  const saved = (list: readonly Income[]) => { loaded.replace(newestFirst(list)); };
  return (
    <Card
      title={t("set.incomes")}
      testId={PREFIX}
      actions={rows === null ? null : <Button testId={NEW} onClick={() => { setOpen({ income: null }); }}>{t("set.income_new")}</Button>}
    >
      <p className="muted">{t("set.incomes_text")}</p>
      {rows === null
        ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={PREFIX} what={what} load={loaded} />
            <Rows rows={rows} today={isoDate(now)} actions={actions} onEdit={(income) => { setOpen({ income }); }} onSaved={saved} />
          </>
        )}
      {open === null || rows === null ? null : (
        <IncomeDialog income={open.income} rows={rows} today={isoDate(now)} actions={actions} onSaved={saved} onClose={() => { setOpen(null); }} />
      )}
    </Card>
  );
}

/** Removing one is done at once, and the message can put it back. */
function Rows({ rows, today, actions, onEdit, onSaved }: {
  readonly rows: readonly Income[];
  readonly today: string;
  readonly actions: SettingsActions;
  readonly onEdit: (income: Income) => void;
  /** The list that the engine keeps now. */
  readonly onSaved: (list: readonly Income[]) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const removing = useAction();
  const present = rows.find((row) => row.from <= today);
  if (rows.length === 0) {
    return <p>{t("set.incomes_none")}</p>;
  }
  const keep = (list: readonly Income[], done: () => void) => { removing.run(() => actions.saveIncomes(list), () => { onSaved(list); done(); }); };
  const remove = (row: Income) => {
    keep(withIncome(rows, row.from, null), () => {
      toast({ text: t("set.income_removed"), action: { label: t("set.undo"), onAct: () => { keep(rows, () => undefined); } } });
    });
  };
  return (
    <>
      <Alert testId={FAILED} failure={removing.failure} />
      <ul className="lines" aria-label={t("set.incomes")} data-testid={LIST}>
        {rows.map((row) => (
          <li key={row.from}>
            <span className="lines-main">
              <span>{row.label}</span>
              <span className="muted">{`${t("set.monthly", { amount: formatMinor(row.monthlyMinor, locale), months: row.months })} · ${t("set.since", { day: formatDay(row.from, locale) })}`}</span>
            </span>
            {row === present ? <Badge tone="ok">{t("set.in_force")}</Badge> : null}
            <Button aria-label={t("set.edit_name", { name: row.label })} onClick={() => { onEdit(row); }}>{t("set.edit")}</Button>
            <Button variant="quiet" busy={removing.busy} aria-label={t("set.remove_name", { name: row.label })} onClick={() => { remove(row); }}>{t("set.remove")}</Button>
          </li>
        ))}
      </ul>
    </>
  );
}

const USUAL_MONTHS = "14";

interface Typed {
  readonly label: string;
  readonly amount: string;
  readonly months: string;
  readonly from: string;
}

const typedOf = (income: Income | null, today: string, locale: Locale): Typed => income === null
  ? { label: "", amount: "", months: USUAL_MONTHS, from: today }
  : { label: income.label, amount: formatMinor(income.monthlyMinor, locale), months: String(income.months), from: income.from };

const aboveZero = (text: string, locale: Locale) => {
  const amount = parseMinor(text, locale);
  return amount.ok && amount.minor > 0 ? amount.minor : null;
};

const dayFault = (day: string, others: readonly Income[]) => {
  if (day < DAYS.first || day > DAYS.last) {
    return "outside";
  }
  return others.some((row) => row.from === day) ? "taken" : null;
};

/** What the fields say, each null where it is not usable, and the income once all of them are. */
function readIncome(typed: Typed, locale: Locale, others: readonly Income[]) {
  const label = typed.label.trim() === "" ? null : typed.label.trim();
  const monthlyMinor = aboveZero(typed.amount, locale);
  const months = parseMonths(typed.months);
  const day = dayFault(typed.from, others);
  const income = label === null || monthlyMinor === null || months === null || day !== null ? null : { label, monthlyMinor, months, from: typed.from };
  return { label, monthlyMinor, months, day, income };
}

function IncomeDialog({ income, rows, today, actions, onSaved, onClose }: {
  readonly income: Income | null;
  readonly rows: readonly Income[];
  readonly today: string;
  readonly actions: SettingsActions;
  readonly onSaved: (list: readonly Income[]) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const before = typedOf(income, today, locale);
  const [typed, setTyped] = useState(before);
  const set = (patch: Partial<Typed>) => { setTyped((now) => ({ ...now, ...patch })); };
  const read = readIncome(typed, locale, rows.filter((row) => row !== income));
  const listWith = (next: Income) => withIncome(rows, income?.from ?? "", next);
  return (
    <SaveDialog
      title={income === null ? t("set.income_new") : t("set.edit_name", { name: income.label })}
      testId={DIALOG}
      dirty={JSON.stringify(typed) !== JSON.stringify(before)}
      body={read.income}
      done={t("set.income_saved")}
      onSave={(next) => actions.saveIncomes(listWith(next))}
      onSaved={(next) => { onSaved(listWith(next)); }}
      onClose={onClose}
    >
      {(need) => (
        <>
          <TextField label={t("set.income_label")} testId={LABEL} maxLength={LONGEST} value={typed.label} error={need(read.label === null)} onText={(text) => { set({ label: text }); }} />
          <MoneyField label={t("set.income_amount")} testId={AMOUNT} text={typed.amount} error={need(read.monthlyMinor === null)} onText={(text) => { set({ amount: text }); }} />
          <TextField label={t("set.income_months")} help={t("set.months_help")} testId={MONTHS} value={typed.months} error={need(read.months === null, t("set.months_wrong"))} onText={(text) => { set({ months: text }); }} />
          <TextField label={t("set.income_from")} testId={DAY} type="date" value={typed.from} error={need(read.day === "outside", t("set.day_wrong")) ?? need(read.day === "taken", t("set.day_taken"))} onText={(from) => { set({ from }); }} />
        </>
      )}
    </SaveDialog>
  );
}
