/** How the engine reads a CSV: the options of a `generic_csv` profile, with its own names. Pure. */

export const CSV_PARSER = "generic_csv";

/** What a column can be for, in the words of the engine. */
export type CsvField =
  | "booking_date" | "value_date" | "description" | "amount" | "debit" | "credit"
  | "currency" | "balance" | "original_amount" | "fx_rate";

const FIELDS: ReadonlySet<string> = new Set<CsvField>([
  "booking_date", "value_date", "description", "amount", "debit", "credit",
  "currency", "balance", "original_amount", "fx_rate",
]);

/** The engine refuses any other key. A column is its title, or its number from zero in a file without a header. */
export interface CsvOptions {
  readonly delimiter: string;
  readonly encoding: "utf-8" | "cp1252";
  readonly skip_rows: number;
  readonly header_row: boolean;
  readonly columns: Readonly<Partial<Record<CsvField, string>>>;
  readonly date_format: string;
  readonly decimal_separator: "," | ".";
  readonly thousands_separator: "" | "." | "," | " ";
  readonly amount_sign: "as_is" | "invert";
  readonly default_currency: string;
}

export const DELIMITERS = [";", ",", "\t", "|"] as const;
export const MOST_SKIPPED = 50;

/** The date formats to choose from. The day comes before the month when both could be. */
export const DATE_FORMATS = [
  "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%Y-%m-%d", "%Y/%m/%d", "%Y%m%d", "%d-%m-%y", "%d/%m/%y", "%m/%d/%Y",
] as const;

/** A date format as a person reads it: the last day of 2026. */
export function formatExample(format: string): string {
  return format.replace("%d", "31").replace("%m", "12").replace("%Y", "2026").replace("%y", "26");
}

/** What the form starts with when neither a file nor a stored profile says more. */
export function emptyOptions(currency: string): CsvOptions {
  return {
    delimiter: ";",
    encoding: "utf-8",
    skip_rows: 0,
    header_row: true,
    columns: { booking_date: "", value_date: "", description: "", amount: "" },
    date_format: DATE_FORMATS[0],
    decimal_separator: ",",
    thousands_separator: ".",
    amount_sign: "as_is",
    default_currency: currency,
  };
}

const CHECKS: Readonly<Record<Exclude<keyof CsvOptions, "columns">, (value: unknown) => boolean>> = {
  delimiter: (value) => typeof value === "string" && /^[\s\S]$/u.test(value),
  encoding: (value) => value === "utf-8" || value === "cp1252",
  skip_rows: (value) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= MOST_SKIPPED,
  header_row: (value) => typeof value === "boolean",
  date_format: (value) => typeof value === "string" && value !== "" && value.length <= 40,
  decimal_separator: (value) => value === "," || value === ".",
  thousands_separator: (value) => value === "" || value === "." || value === "," || value === " ",
  amount_sign: (value) => value === "as_is" || value === "invert",
  default_currency: (value) => typeof value === "string" && /^[A-Z]{3}$/u.test(value),
};

/** Stored options, or null when the engine could not use them. Release 0.1.0 stored other keys. */
export function readOptions(value: unknown): CsvOptions | null {
  if (typeof value !== "object" || value === null || !("columns" in value)) {
    return null;
  }
  const given: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(value));
  const known = Object.keys(given).length === Object.keys(CHECKS).length + 1;
  const sound = Object.entries(CHECKS).every(([key, check]) => check(given[key]));
  const options = value as CsvOptions;
  return known && sound && isMapping(given.columns) && missingField(options) === null ? options : null;
}

function isMapping(value: unknown): boolean {
  return typeof value === "object" && value !== null
    && Object.entries(value).every(([key, column]) => FIELDS.has(key) && typeof column === "string");
}

/** The first thing that a person still has to choose, or null. */
export function missingField(options: CsvOptions): CsvField | "default_currency" | null {
  const needed: readonly CsvField[] = ["booking_date", "value_date", "description", ...amountFields(options)];
  const open = needed.find((field) => (options.columns[field] ?? "") === "");
  return open ?? (CHECKS.default_currency(options.default_currency) ? null : "default_currency");
}

/** One column with a sign, or one for money out and one for money in. */
export function amountFields({ columns }: Pick<CsvOptions, "columns">): readonly CsvField[] {
  return columns.debit === undefined && columns.credit === undefined ? ["amount"] : ["debit", "credit"];
}

/** The options as they are sent: a column that was not chosen is left out. */
export function sentOptions(options: CsvOptions): CsvOptions {
  return { ...options, columns: Object.fromEntries(Object.entries(options.columns).filter(([, column]) => column !== "")) };
}

/** A column chosen for a field. An empty text takes an optional field away. */
export function withColumn(options: CsvOptions, field: CsvField, column: string): CsvOptions {
  return { ...options, columns: { ...options.columns, [field]: column } };
}

const AMOUNTS: ReadonlySet<string> = new Set<CsvField>(["amount", "debit", "credit"]);

/** Change between one amount column and two. The columns of the other way are forgotten. */
export function withAmountShape(options: CsvOptions, shape: "one" | "two"): CsvOptions {
  const others = Object.entries(options.columns).filter(([field]) => !AMOUNTS.has(field));
  return { ...options, columns: { ...Object.fromEntries(others), ...(shape === "one" ? { amount: "" } : { debit: "", credit: "" }) } };
}

/** A code the engine accepts, made of the name, that no other profile has. */
export function profileCode(name: string, taken: readonly string[]): string {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/gu, "_").replace(/^[^a-z]+|_+$/gu, "").slice(0, 50);
  const base = plain === "" ? "csv" : plain;
  for (let turn = 2; ; turn += 1) {
    const code = turn === 2 ? base : `${base}_${String(turn - 1)}`;
    if (!taken.includes(code)) {
      return code;
    }
  }
}
