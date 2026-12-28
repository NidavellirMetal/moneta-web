import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { EVERY_LINE, periodOf, PERIODS, periodSpan, type LineFilter } from "../../domain/filters.ts";
import { formatMinor, parseMinor, type Locale } from "../../domain/format.ts";
import { spanText } from "../../domain/period.ts";
import { partSource, PART_SOURCES, type CodedChoice, type TxnCatalog } from "../../domain/txnRead.ts";
import { Field, MoneyField } from "../kit/Field.tsx";
import { FilterBar, SearchField } from "../kit/FilterBar.tsx";
import type { Chip } from "../kit/look.ts";
import { useLocale } from "../kit/useLocale.ts";
import { sourceLabel } from "../review/labels.ts";
import { choiceName, isKind, KIND_IDS, KINDS } from "./labels.ts";
import { useSubcategories } from "../useSubcategories.ts";

const SEARCH = "txn-search";
const BAR = "txn-filters";
/** The value of the address for the signed-in person. */
const ME = "me";

type Change = (next: LineFilter) => void;

interface Option {
  readonly id: string;
  readonly name: string;
}

/** The filters of the list. Each one is in the address, but not the search text. */
export function LineFilters({ filter, catalog, actions, today, onChange }: {
  readonly filter: LineFilter;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  /** `YYYY-MM-DD`. */
  readonly today: string;
  readonly onChange: Change;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const subcategories = useSubcategories(actions, [filter.category]).rows;
  const labels = (choices: readonly CodedChoice[]) => choices.map((choice) => ({ id: choice.id, name: choiceName(choices, choice.id, locale) }));
  const chips = useChips(filter, catalog, subcategories, locale);
  return (
    <FilterBar
      testId={BAR}
      value={filter}
      empty={EVERY_LINE}
      chips={chips}
      onChange={onChange}
      fields={(value, set) => (
        <>
          <PeriodFields filter={value} today={today} onChange={set} />
          <Pick label={t("txn.scope")} value={value.scope} options={labels(catalog.scopes)} onPick={(scope) => { set({ ...value, scope }); }} />
          <Pick label={t("txn.category")} value={value.category} options={labels(catalog.categories)} onPick={(category) => { set({ ...value, category, subcategory: "" }); }} />
          <SearchField label={t("txn.search")} testId={SEARCH} value={value.q} onSearch={(text) => { set({ ...value, q: text.trim() }); }} />
        </>
      )}
      more={(value, set) => (
        <>
          <Pick label={t("txn.subcategory")} value={value.subcategory} options={labels(subcategories.filter((row) => row.categoryId === value.category))} onPick={(subcategory) => { set({ ...value, subcategory }); }} />
          <Pick label={t("txn.account")} value={value.account} options={catalog.accounts} onPick={(account) => { set({ ...value, account }); }} />
          <Pick label={t("txn.tag")} value={value.tag} options={catalog.tags} onPick={(tag) => { set({ ...value, tag }); }} />
          <Pick label={t("txn.kind")} value={value.kind} options={KIND_IDS.map((id) => ({ id, name: t(KINDS[id]) }))} onPick={(kind) => { set({ ...value, kind }); }} />
          <Pick label={t("txn.source")} value={value.source} options={PART_SOURCES.map((id) => ({ id, name: sourceLabel(t, id) }))} onPick={(source) => { set({ ...value, source }); }} />
          <Amount label={t("txn.min")} value={value.min} onAmount={(min) => { set({ ...value, min }); }} />
          <Amount label={t("txn.max")} value={value.max} onAmount={(max) => { set({ ...value, max }); }} />
          <Pick label={t("txn.split")} value={value.split} options={yesNo(t("txn.split_yes"), t("txn.split_no"))} onPick={(split) => { set({ ...value, split }); }} />
          <Pick label={t("txn.linked")} value={value.linked} options={yesNo(t("txn.linked_yes"), t("txn.linked_no"))} onPick={(linked) => { set({ ...value, linked }); }} />
          <Pick label={t("txn.confirmed")} value={value.by} options={[{ id: ME, name: t("txn.by_me") }]} onPick={(by) => { set({ ...value, by }); }} />
        </>
      )}
    />
  );
}

function yesNo(yes: string, no: string): readonly Option[] {
  return [{ id: "yes", name: yes }, { id: "no", name: no }];
}

/** One filter with a short list of values. A value of the address that is not in the list is shown as it is. */
function Pick({ label, value, options, onPick }: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly Option[];
  readonly onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => { onPick(event.currentTarget.value); }}>
          <option value="">{t("txn.any")}</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          {value === "" || options.some((option) => option.id === value) ? null : <option value={value}>{value}</option>}
        </select>
      )}
    </Field>
  );
}

const PERIOD_TEXT = {
  all: "txn.period_all",
  month: "txn.period_month",
  last_month: "txn.period_last_month",
  year: "txn.period_year",
  last_year: "txn.period_last_year",
} as const;

const OTHER = "other";

/** A usual span, or two days of the person's own. */
function PeriodFields({ filter, today, onChange }: { readonly filter: LineFilter; readonly today: string; readonly onChange: Change }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const shown = open ? OTHER : periodOf(filter, today);
  const pick = (id: string) => {
    const span = PERIODS.find((item) => item === id);
    setOpen(span === undefined);
    if (span !== undefined) {
      onChange({ ...filter, ...periodSpan(span, today) });
    }
  };
  return (
    <>
      <Field label={t("txn.period")}>
        {(control) => (
          <select {...control} value={shown} onChange={(event) => { pick(event.currentTarget.value); }}>
            {PERIODS.map((id) => <option key={id} value={id}>{t(PERIOD_TEXT[id])}</option>)}
            <option value={OTHER}>{t("txn.period_days")}</option>
          </select>
        )}
      </Field>
      {shown === OTHER ? (
        <>
          <Day label={t("txn.from")} value={filter.from} onDay={(from) => { onChange({ ...filter, from }); }} />
          <Day label={t("txn.to")} value={filter.to} onDay={(to) => { onChange({ ...filter, to }); }} />
        </>
      ) : null}
    </>
  );
}

function Day({ label, value, onDay }: { readonly label: string; readonly value: string; readonly onDay: (day: string) => void }) {
  return (
    <Field label={label}>
      {(control) => <input {...control} type="date" value={value} onChange={(event) => { onDay(event.currentTarget.value); }} />}
    </Field>
  );
}

/** An amount that counts once the person leaves the field, or presses Enter. */
function Amount({ label, value, onAmount }: { readonly label: string; readonly value: string; readonly onAmount: (minor: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const written = value === "" ? "" : formatMinor(Number(value), locale);
  const [typed, setTyped] = useState({ value, text: written });
  const text = typed.value === value ? typed.text : written;
  const tell = () => {
    const read = parseMinor(text, locale);
    const next = text.trim() === "" ? "" : read.ok ? String(read.minor) : value;
    if (next !== value) {
      onAmount(next);
    }
  };
  return (
    <div className="contents" onBlur={tell} onKeyDown={(event) => { if (event.key === "Enter") { tell(); } }}>
      <MoneyField label={label} help={t("txn.amount_help")} text={text} onText={(next) => { setTyped({ value, text: next }); }} />
    </div>
  );
}

/** Each filter that is on, in words. */
function useChips(filter: LineFilter, catalog: TxnCatalog, subcategories: readonly CodedChoice[], locale: Locale): readonly Chip<LineFilter>[] {
  const { t } = useTranslation();
  const chip = (key: keyof LineFilter, name: string, value: string): Chip<LineFilter>[] =>
    filter[key] === "" ? [] : [{ id: key, label: `${name}: ${value}`, without: { ...filter, [key]: "" } }];
  const span = spanText(filter.from, filter.to, locale);
  const named = (rows: readonly Option[], id: string) => rows.find((row) => row.id === id)?.name ?? id;
  return [
    ...(span === null ? [] : [{ id: "period", label: `${t("txn.period")}: ${span}`, without: { ...filter, from: "", to: "" } }]),
    ...chip("scope", t("txn.scope"), choiceName(catalog.scopes, filter.scope, locale)),
    ...(filter.category === "" ? [] : [{
      id: "category",
      label: `${t("txn.category")}: ${choiceName(catalog.categories, filter.category, locale)}`,
      without: { ...filter, category: "", subcategory: "" },
    }]),
    ...chip("subcategory", t("txn.subcategory"), choiceName(subcategories, filter.subcategory, locale)),
    ...chip("q", t("txn.search"), filter.q),
    ...chip("account", t("txn.account"), named(catalog.accounts, filter.account)),
    ...chip("tag", t("txn.tag"), named(catalog.tags, filter.tag)),
    ...chip("kind", t("txn.kind"), isKind(filter.kind) ? t(KINDS[filter.kind]) : filter.kind),
    ...chip("source", t("txn.source"), sourceLabel(t, partSource(filter.source))),
    ...chip("min", t("txn.min"), formatMinor(Number(filter.min), locale)),
    ...chip("max", t("txn.max"), formatMinor(Number(filter.max), locale)),
    ...chip("split", t("txn.split"), filter.split === "yes" ? t("txn.split_yes") : t("txn.split_no")),
    ...chip("linked", t("txn.linked"), filter.linked === "yes" ? t("txn.linked_yes") : t("txn.linked_no")),
    ...chip("by", t("txn.confirmed"), t("txn.by_me")),
    ...(filter.import === "" ? [] : [{ id: "import", label: t("txn.one_import"), without: { ...filter, import: "" } }]),
  ];
}
