import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { amountFields, DATE_FORMATS, DELIMITERS, formatExample, MOST_SKIPPED, withAmountShape, withColumn, type CsvField, type CsvOptions } from "../../domain/csvOptions.ts";
import { Field } from "../kit/Field.tsx";

export type Labels = Readonly<Record<CsvField | "default_currency", string>>;

export function useFieldLabels(): Labels {
  const { t } = useTranslation();
  return {
    booking_date: t("import.booking_date"),
    value_date: t("import.value_date"),
    description: t("import.description"),
    amount: t("import.amount"),
    debit: t("import.debit"),
    credit: t("import.credit"),
    balance: t("import.balance"),
    currency: t("import.currency"),
    original_amount: t("import.original"),
    fx_rate: t("import.amount"),
    default_currency: t("import.default_currency"),
  };
}

const NEEDED = ["booking_date", "value_date", "description"] as const;
const OPTIONAL = ["balance", "currency", "original_amount"] as const;

interface Option {
  readonly value: string;
  readonly label: string;
}

/** A choice from a list. A stored value that the list does not have stays, so that nothing changes by itself. */
export function Pick({ label, value, choices, onChange }: {
  readonly label: string;
  readonly value: string;
  readonly choices: readonly Option[];
  readonly onChange: (value: string) => void;
}) {
  const all = choices.some((choice) => choice.value === value) ? choices : [{ value, label: value }, ...choices];
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => { onChange(event.target.value); }}>
          {all.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      )}
    </Field>
  );
}

/** How the file is cut into rows and columns. */
export function CutFields({ options, onCut }: { readonly options: CsvOptions; readonly onCut: (change: Partial<CsvOptions>) => void }) {
  const { t } = useTranslation();
  const names = [t("import.semicolon"), t("import.comma"), t("import.tab"), t("import.pipe")];
  return (
    <div className="import-fields">
      <Pick label={t("import.delimiter")} value={options.delimiter} choices={DELIMITERS.map((value, at) => ({ value, label: names[at] ?? value }))} onChange={(delimiter) => { onCut({ delimiter }); }} />
      <Pick
        label={t("import.encoding")}
        value={options.encoding}
        choices={ENCODINGS}
        onChange={(encoding) => { onCut({ encoding: encoding === "cp1252" ? encoding : "utf-8" }); }}
      />
      <Field label={t("import.skip_rows")}>
        {(control) => (
          <input
            {...control}
            type="number"
            min={0}
            max={MOST_SKIPPED}
            value={options.skip_rows}
            onChange={(event) => { onCut({ skip_rows: Math.min(MOST_SKIPPED, Math.max(0, Math.trunc(Number(event.target.value)))) }); }}
          />
        )}
      </Field>
      <label className="import-check">
        <input type="checkbox" checked={options.header_row} onChange={(event) => { onCut({ header_row: event.target.checked }); }} />
        <span>{t("import.header_row")}</span>
      </label>
    </div>
  );
}

const ENCODINGS: readonly Option[] = [{ value: "utf-8", label: "UTF-8" }, { value: "cp1252", label: "Windows-1252" }];

/** Which column is what. Without a file, the titles are typed. */
export function ColumnFields({ options, choices, labels, onChange }: {
  readonly options: CsvOptions;
  readonly choices: readonly Option[] | null;
  readonly labels: Labels;
  readonly onChange: (options: CsvOptions) => void;
}) {
  const { t } = useTranslation();
  const column = (field: CsvField, empty: string) => (
    <ColumnPick key={field} label={labels[field]} empty={empty} value={options.columns[field] ?? ""} choices={choices} onChange={(value) => { onChange(withColumn(options, field, value)); }} />
  );
  const amounts = amountFields(options);
  const shape = (id: "one" | "two", label: string): ReactNode => (
    <label className="import-check">
      <input type="radio" name="amount-shape" checked={(amounts.length === 1) === (id === "one")} onChange={() => { onChange(withAmountShape(options, id)); }} />
      <span>{label}</span>
    </label>
  );
  return (
    <>
      <div className="import-fields">
        {NEEDED.map((field) => column(field, t("import.choose")))}
      </div>
      <fieldset className="import-fields">
        <legend>{labels.amount}</legend>
        <div className="import-shapes">
          {shape("one", t("import.one_column"))}
          {shape("two", t("import.two_columns"))}
        </div>
        {amounts.map((field) => column(field, t("import.choose")))}
      </fieldset>
      <div className="import-fields">
        {OPTIONAL.map((field) => column(field, t("import.no_column")))}
      </div>
    </>
  );
}

function ColumnPick({ label, empty, value, choices, onChange }: {
  readonly label: string;
  /** What no choice is called. */
  readonly empty: string;
  readonly value: string;
  readonly choices: readonly Option[] | null;
  readonly onChange: (value: string) => void;
}) {
  if (choices !== null) {
    return <Pick label={label} value={value} choices={[{ value: "", label: empty }, ...choices]} onChange={onChange} />;
  }
  return <Field label={label}>{(control) => <input {...control} type="text" value={value} onChange={(event) => { onChange(event.target.value); }} />}</Field>;
}

/** How dates and amounts are written in the file. */
export function FormatFields({ options, onChange }: { readonly options: CsvOptions; readonly onChange: (options: CsvOptions) => void }) {
  const { t } = useTranslation();
  const decimals: readonly Option[] = [{ value: ",", label: t("import.comma") }, { value: ".", label: t("import.point") }];
  const groups: readonly (Option & { readonly value: CsvOptions["thousands_separator"] })[] = [{ value: "", label: t("import.no_groups") }, { value: ".", label: t("import.point") }, { value: ",", label: t("import.comma") }, { value: " ", label: t("import.space") }];
  const signs: readonly Option[] = [{ value: "as_is", label: t("import.sign_as_is") }, { value: "invert", label: t("import.sign_invert") }];
  return (
    <div className="import-fields">
      <Pick label={t("import.date_format")} value={options.date_format} choices={DATE_FORMATS.map((value) => ({ value, label: formatExample(value) }))} onChange={(date_format) => { onChange({ ...options, date_format }); }} />
      <Pick label={t("import.decimal")} value={options.decimal_separator} choices={decimals} onChange={(value) => { onChange(withDecimal(options, value === "." ? value : ",")); }} />
      <Pick
        label={t("import.thousands")}
        value={options.thousands_separator}
        choices={groups.filter((choice) => choice.value !== options.decimal_separator)}
        onChange={(value) => { onChange({ ...options, thousands_separator: groups.find((choice) => choice.value === value)?.value ?? "" }); }}
      />
      <Pick label={t("import.sign")} value={options.amount_sign} choices={signs} onChange={(value) => { onChange({ ...options, amount_sign: value === "invert" ? value : "as_is" }); }} />
      <Field label={t("import.default_currency")}>
        {(control) => <input {...control} type="text" maxLength={3} value={options.default_currency} onChange={(event) => { onChange({ ...options, default_currency: event.target.value.toUpperCase() }); }} />}
      </Field>
    </div>
  );
}

/** One character cannot mark the cents and the thousands, so the thousands take the other one. */
function withDecimal(options: CsvOptions, decimal: CsvOptions["decimal_separator"]): CsvOptions {
  const other = decimal === "," ? "." : ",";
  return { ...options, decimal_separator: decimal, thousands_separator: options.thousands_separator === decimal ? other : options.thousands_separator };
}
