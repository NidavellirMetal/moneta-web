import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { DATE_FORMATS, type CsvOptions } from "./csvOptions.ts";
import { fits, guessOptions, recut, sampleTable } from "./csvGuess.ts";
import {
  columnChoices,
  columnIndex,
  csvRows,
  decode,
  isReadable,
  isUtf8,
  previewLines,
  readDay,
  readMinor,
  tableOf,
} from "./csvPreview.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);

const FILE = [
  "Extrato inventado;;;;;",
  "",
  "Data Movimento;Data Valor;Descrição;Montante;Moeda;Saldo",
  "28-11-2026;27-11-2026;LOJA TESTE;-1.084,60;EUR;100,00",
  '29-11-2026;29-11-2026;"CAFE ""MODELO""; CENTRO";-3,2;EUR;96,80',
  "31-02-2026;01-03-2026;HOTEL TESTE;12;EUR;108,80",
  ";;;;;",
  "Fim do extrato;;;;;",
].join("\r\n");

function shown(text: string, change: Partial<CsvOptions> = {}) {
  const bytes = bytesOf(text);
  const options = { ...guessOptions(bytes, "EUR"), ...change };
  const table = sampleTable(bytes, options);
  return { options, table, lines: previewLines(table, options) };
}

void test("a quoted field with a separator, a quote, or a line break stays one field", async () => {
  const cell = fc.string({ unit: fc.constantFrom("a", ";", ",", '"', "\n", "\r", " ", "é"), maxLength: 8 });
  const rows = fc.array(fc.array(cell, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 5 });
  await fc.assert(fc.property(rows, fc.constantFrom(";", ",", "\t"), fc.constantFrom("\n", "\r\n"), (given, delimiter, end) => {
    const text = given.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(delimiter)).join(end);
    assert.deepEqual(csvRows(text, delimiter, 10), given);
  }));
});

void test("the reader keeps empty rows and fields, and a quote that is not closed", () => {
  assert.deepEqual(csvRows("a;;\n\nb", ";", 9), [["a", "", ""], [], ["b"]]);
  assert.deepEqual(csvRows('"a"b;c"d\n"open;\nend', ";", 9), [["ab", 'c"d'], ["open;\nend"]]);
  assert.equal(csvRows("a\nb\nc", ";", 2).length, 2);
});

void test("the guess finds the title row, the columns, and the formats", () => {
  const { options, lines } = shown(FILE);
  assert.deepEqual(options, {
    delimiter: ";", encoding: "utf-8", skip_rows: 2, header_row: true, date_format: "%d-%m-%Y",
    decimal_separator: ",", thousands_separator: ".", amount_sign: "as_is", default_currency: "EUR",
    columns: { booking_date: "Data Movimento", value_date: "Data Valor", description: "Descrição", amount: "Montante", currency: "Moeda", balance: "Saldo" },
  });
  assert.equal(lines.length, 3);
  const none = shown("Extrato inventado\nData;Texto;Valor\n");
  assert.deepEqual([none.options.skip_rows, none.options.header_row, none.lines.length], [1, true, 0]);
});

void test("the lines are read as the engine reads them, up to a row without a date", () => {
  const { options, table, lines } = shown(FILE.replace("Extrato inventado;;;;;", "Extrato inventado"));
  assert.equal(options.skip_rows, 2);
  assert.deepEqual(options.columns, {
    booking_date: "Data Movimento", value_date: "Data Valor", description: "Descrição", amount: "Montante", balance: "Saldo", currency: "Moeda",
  });
  assert.deepEqual(lines.map((line) => [line.row, line.booking.value, line.amount.value, isReadable(line)]), [
    [4, "2026-11-28", -108460, true],
    [5, "2026-11-29", -320, true],
    [6, null, 1200, false],
  ]);
  assert.equal(lines[1]?.description.value, 'CAFE "MODELO"; CENTRO');
  assert.equal(lines[2]?.booking.raw, "31-02-2026");
  assert.equal(columnChoices(table, options)[2]?.label, "Descrição");
});

void test("a file with money out and in, in the older encoding and without titles", () => {
  const text = "2026-11-28,2026-11-28,LOJA TESTE,12.30,\n2026-11-29,2026-11-29,DEVOLUÇÃO,,4.00\n";
  const bytes = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  assert.equal(isUtf8(bytes), false);
  const guess = guessOptions(bytes, "EUR");
  assert.deepEqual([guess.encoding, guess.header_row, guess.delimiter, guess.date_format, guess.decimal_separator], ["cp1252", false, ",", "%Y-%m-%d", "."]);
  const options: CsvOptions = { ...guess, columns: { booking_date: "0", value_date: "1", description: "2", debit: "3", credit: "4" } };
  const table = tableOf(csvRows(decode(bytes, "cp1252"), ",", 9), options);
  assert.deepEqual(previewLines(table, options).map((line) => [line.description.value, line.amount.value]), [["LOJA TESTE", -1230], ["DEVOLUÇÃO", 400]]);
  assert.deepEqual(previewLines(table, { ...options, amount_sign: "invert" }).map((line) => line.amount.value), [1230, -400]);
  assert.equal(columnChoices(table, options)[2]?.label, "3: LOJA TESTE");
  assert.deepEqual([columnIndex(table, options, "9"), columnIndex(table, options, "x")], [9, -1]);
});

void test("columns with the titles of money out and in are chosen, and one date serves for both", () => {
  const { options, lines } = shown("Dia\tTexto\tDébito\tCrédito\n1/2/2026\tLOJA TESTE\t3,00\t\n2/2/2026\tLOJA MODELO\t\tx\n");
  assert.equal(options.delimiter, "\t");
  assert.deepEqual([options.columns.booking_date, options.columns.value_date], ["Dia", "Dia"]);
  assert.equal(options.columns.debit, undefined);
  const mapped = shown("Dia\tTexto\tDébito\tCrédito\n1/2/2026\tLOJA TESTE\t3,00\t\n2/2/2026\tLOJA MODELO\t\t1 500,00\n");
  assert.deepEqual([mapped.options.columns.debit, mapped.options.columns.credit, mapped.options.thousands_separator], ["Débito", "Crédito", " "]);
  assert.deepEqual(mapped.lines.map((line) => line.amount.value), [-300, 150000]);
  assert.equal(lines.length, 2);
});

void test("another separator or another title row finds the columns again", () => {
  const bytes = bytesOf(FILE.replace("Extrato inventado;;;;;", "Extrato inventado"));
  const wrong = recut(bytes, { ...guessOptions(bytes, "EUR"), delimiter: "|" });
  assert.deepEqual([wrong.columns.booking_date, wrong.columns.amount], ["", ""]);
  const right = recut(bytes, { ...wrong, delimiter: ";" });
  assert.equal(right.columns.booking_date, "Data Movimento");
  assert.equal(recut(bytes, { ...right, skip_rows: 3, header_row: false }).columns.booking_date, "0");
});

void test("the format that reads the most dates wins", () => {
  const { options } = shown("Date,Text,Amount\n11/05/2026,SHOP,1.00\n11/06/2026,SHOP,2.00\n11/28/2026,SHOP,1.50\n");
  assert.deepEqual([options.date_format, options.decimal_separator, options.thousands_separator], ["%m/%d/%Y", ".", ","]);
  const grouped = shown("Date;Text;Amount\n11/28/2026;SHOP;-1,234.50\n");
  assert.deepEqual(grouped.lines.map((line) => line.amount.value), [-123450]);
});

void test("a cell the engine refuses is marked", () => {
  const { lines } = shown("Data;Texto;Valor;Moeda;Saldo\n28-11-2026;;1,00;eur;x\n28-11-2026;LOJA;;;\n", {
    columns: { booking_date: "Data", value_date: "Data", description: "Texto", amount: "Valor", currency: "Moeda", balance: "Saldo" },
  });
  assert.deepEqual([lines[0]?.description.ok, lines[0]?.currency.ok, lines[0]?.balance.ok], [false, false, false]);
  assert.deepEqual([lines[1]?.amount.ok, lines[1]?.currency.value, lines[1]?.balance.ok], [false, "EUR", true]);
});

void test("the amount in another currency has the form the engine reads, and its column is found", () => {
  const text = "Data;Texto;Valor;Original\n28-11-2026;HOTEL TESTE;-9,20;-1.010,00USD\n28-11-2026;LOJA TESTE;-1,00;\n";
  const { options, lines } = shown(text);
  assert.equal(options.columns.original_amount, "Original");
  assert.deepEqual(lines.map((line) => [line.original.value, isReadable(line)]), [["-1.010,00USD", true], ["", true]]);
  assert.equal(shown(text.replace("00USD", "00 USD"), { columns: options.columns }).lines[0]?.original.ok, false);
});

void test("options fit a file when they read its first line", () => {
  const bytes = bytesOf(FILE);
  const options = guessOptions(bytes, "EUR");
  assert.deepEqual([options, { ...options, delimiter: "," }, { ...options, columns: { ...options.columns, amount: "Valor" } }].map((item) => fits(bytes, item)), [true, false, false]);
});

void test("a day is read in its format only, between 2000 and 2100", async () => {
  assert.equal(readDay(" 1/2/2026 ", "%d/%m/%Y"), "2026-02-01");
  assert.equal(readDay("20261231", "%Y%m%d"), "2026-12-31");
  assert.equal(readDay("31.12.26", "%d.%m.%y"), "2026-12-31");
  assert.deepEqual(["31-02-2026", "1-1-1999", "1-1-2101", "2026-01-01", ""].map((text) => readDay(text, "%d-%m-%Y")), [null, null, null, null, null]);
  assert.equal(readDay("31 Dec 2026", "%d %b %Y"), null);
  await fc.assert(fc.property(fc.date({ min: new Date("2000-01-01"), max: new Date("2099-12-31"), noInvalidDate: true }), fc.constantFrom(...DATE_FORMATS), (day, format) => {
    const [year = "", month = "", date = ""] = day.toISOString().slice(0, 10).split("-");
    const text = format.replace("%d", date).replace("%m", month).replace("%Y", year).replace("%y", year.slice(2));
    return readDay(text, format) === (format.includes("%y") && year >= "2069" ? null : `${year}-${month}-${date}`);
  }));
});

void test("an amount is read with its separators only", () => {
  const pt = { decimal_separator: ",", thousands_separator: "." } as const;
  assert.deepEqual(["1.084,60", "-3,2", "+12", ",5", "- 1,00", "0", "-0,00", "1234,00"].map((text) => readMinor(text, pt)), [108460, -320, 1200, 50, -100, 0, 0, 123400]);
  assert.deepEqual(["", "-", "1,234", "1.0,00", "1,2,3", "1 000,00", "12 €", "."].map((text) => readMinor(text, pt)), [null, null, null, null, null, null, null, null]);
  assert.equal(readMinor("1 000.50", { decimal_separator: ".", thousands_separator: " " }), 100050);
  assert.equal(readMinor("1000.50", { decimal_separator: ".", thousands_separator: "" }), 100050);
});
