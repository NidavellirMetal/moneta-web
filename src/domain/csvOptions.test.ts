import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import {
  amountFields,
  emptyOptions,
  formatExample,
  missingField,
  profileCode,
  readOptions,
  sentOptions,
  withAmountShape,
  withColumn,
  type CsvOptions,
} from "./csvOptions.ts";

const options: CsvOptions = {
  delimiter: ";",
  encoding: "utf-8",
  skip_rows: 0,
  header_row: true,
  columns: { booking_date: "Data", value_date: "Data valor", description: "Texto", amount: "Montante" },
  date_format: "%d-%m-%Y",
  decimal_separator: ",",
  thousands_separator: ".",
  amount_sign: "as_is",
  default_currency: "EUR",
};

void test("stored options are read only in the shape of the engine", () => {
  assert.deepEqual(readOptions({ ...options }), options);
  assert.equal(readOptions({ date: "Data", description: "Texto", amount: "Valor", decimal: "comma", sign: "signed" }), null);
  assert.equal(readOptions(null), null);
  const wrong: readonly Readonly<Record<string, unknown>>[] = [
    { delimiter: ";;" }, { encoding: "latin1" }, { skip_rows: 51 }, { skip_rows: 1.5 }, { header_row: "yes" }, { date_format: "" },
    { decimal_separator: ";" }, { thousands_separator: "," }, { amount_sign: "signed" }, { default_currency: "euro" }, { extra: 1 },
    { columns: [] }, { columns: { ...options.columns, other: "x" } }, { columns: { ...options.columns, amount: 3 } }, { columns: null },
  ];
  assert.deepEqual(wrong.map((change) => readOptions({ ...options, ...change })), wrong.map(() => null));
});

void test("the amount is one column or two, and a field that is not chosen is named", () => {
  assert.equal(missingField(options), null);
  assert.equal(missingField(withColumn(options, "value_date", "")), "value_date");
  assert.equal(missingField({ ...options, default_currency: "" }), "default_currency");
  const two = withAmountShape(options, "two");
  assert.deepEqual([amountFields(options), amountFields(two)], [["amount"], ["debit", "credit"]]);
  assert.equal(missingField(two), "debit");
  assert.equal(missingField(withColumn(two, "debit", "Saída")), "credit");
  assert.equal(missingField(withAmountShape(two, "one")), "amount");
  assert.equal("amount" in two.columns, false);
  assert.equal(missingField(emptyOptions("EUR")), "booking_date");
});

void test("an optional column that was not chosen is not sent", () => {
  assert.deepEqual(sentOptions(withColumn(options, "balance", "")).columns, options.columns);
  assert.equal(sentOptions(withColumn(options, "balance", "Saldo")).columns.balance, "Saldo");
});

void test("a date format is shown as a date", () => {
  assert.deepEqual(["%d-%m-%Y", "%y%m%d"].map(formatExample), ["31-12-2026", "261231"]);
});

void test("a profile code follows the name, and is new", async () => {
  assert.equal(profileCode("Conta Ação 2", []), "conta_acao_2");
  assert.equal(profileCode("Conta", ["conta", "conta_2"]), "conta_3");
  assert.equal(profileCode("123 !", []), "csv");
  await fc.assert(fc.property(fc.string({ maxLength: 80 }), fc.array(fc.constantFrom<string>("csv", "a", "b_2")), (name, taken) => {
    const code = profileCode(name, taken);
    return /^[a-z][a-z0-9_]{0,63}$/u.test(code) && !taken.includes(code);
  }));
});
