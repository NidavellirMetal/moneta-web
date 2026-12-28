import assert from "node:assert/strict";
import { test } from "node:test";

import * as fc from "fast-check";

import { earlierImport, editedLines, readImport, readProfile, readUploaded, revertCounts, type Profile } from "./importRead.ts";
import { fileKind, fileSize, importHref, importTab, linesHref, MAX_UPLOAD_BYTES, presetProfile, profilesFor, rejectFiles, withProfile } from "./importWizard.ts";

const options = {
  delimiter: ";",
  encoding: "utf-8",
  skip_rows: 0,
  header_row: true,
  columns: { booking_date: "Data", value_date: "Data", description: "Texto", amount: "Valor" },
  date_format: "%d-%m-%Y",
  decimal_separator: ",",
  thousands_separator: ".",
  amount_sign: "as_is",
  default_currency: "EUR",
};

function profile(id: string, accountId: string | null, stored: unknown = options): Profile {
  const read = readProfile({ id, code: id, name: id, parser: "generic_csv", options: stored, account_id: accountId });
  assert.ok(read !== null);
  return read;
}

void test("one file of a known kind is accepted, up to 10 MB", async () => {
  assert.deepEqual(["MOV.CSV", "note.pdf", "book.xls", "book.xlsx", "notes.txt", "noext"].map(fileKind), ["csv", "pdf", "xls", "xlsx", null, null]);
  const csv = { name: "mov.csv", size: 12 };
  assert.deepEqual([[csv], [], [csv, csv], [{ name: "a.txt", size: 1 }], [{ ...csv, size: MAX_UPLOAD_BYTES + 1 }]].map(rejectFiles), [null, "one", "one", "kind", "too_large"]);
  await fc.assert(fc.property(fc.string(), (name) => fileKind(name) === null || /\.(pdf|csv|xlsx?)$/iu.test(name) || /^(pdf|csv|xlsx?)$/iu.test(name)));
});

void test("a size is short, and never zero", () => {
  assert.deepEqual([0, 1025, 86_000, 1_600_000].map((bytes) => fileSize(bytes, "pt-PT")), ["1 KB", "2 KB", "84 KB", "1,5 MB"]);
});

void test("the profiles are the ones of the account, and the only one of its own is chosen", () => {
  const [own, other, shared, old] = [profile("own", "a"), profile("other", "b"), profile("shared", null), profile("old", "a", { date: "Data" })];
  assert.deepEqual(profilesFor([own, other, shared, old, { ...own, parser: "bank_pdf" }], "a"), [own, shared, old]);
  assert.deepEqual(withProfile([own, other], { ...own, name: "Novo" }).map((item) => item.name), ["Novo", "other"]);
  assert.deepEqual(withProfile([own], shared), [own, shared]);
  assert.equal(old.options, null);
  assert.equal(presetProfile([own, other, shared, old], "a"), "own");
  assert.equal(presetProfile([own, profile("two", "a")], "a"), "");
  assert.equal(presetProfile([shared, old], "a"), "");
});

void test("the addresses of an import", () => {
  assert.deepEqual(["/import", "/import/history?x=1", "/import/profiles", "/import/other"].map(importTab), ["file", "history", "profiles", "file"]);
  assert.equal(linesHref({ id: "b1" }), "/transactions?import=b1");
  assert.deepEqual([importHref({ id: "b 1", pending: 1 }), importHref({ id: "b1", pending: 0 })], ["/review?batch=b%201", "/import/history"]);
});

void test("a refusal names the earlier import, and an odd body names none", () => {
  assert.equal(earlierImport({ errors: [{ pointer: "/batch_id", code: "already_imported", message: "b1" }] }), "b1");
  assert.deepEqual([null, {}, { errors: [null, { code: "other", message: "b1" }] }, { errors: [{ code: "already_imported" }] }].map(earlierImport), [null, null, null, null]);
});

void test("an answer without its parts gives empty ones", () => {
  assert.equal(readImport({ id: "" }), null);
  assert.equal(readUploaded(null), null);
  assert.equal(readProfile([]), null);
  const row = readImport({ id: "b1", balance: { mismatch_count: 0 } });
  assert.deepEqual([row?.balance, row?.bands, row?.from, row?.refreshing], [{ count: 0, rows: [] }, { high: 0, medium: 0, low: 0 }, "", false]);
  assert.equal(readImport({ id: "b1" })?.balance, null);
  assert.deepEqual(revertCounts({ unlinked_count: -1 }), { unlinked: 0, reopened: 0 });
});

void test("the lines that block a revert keep their sign, and a broken one is only counted", () => {
  const line = { id: "t1", value_date: "2026-11-03", description: "LOJA", amount_minor: -1050 };
  assert.deepEqual(editedLines({ edited_count: 60, edited_lines: [line, { ...line, id: "" }, { ...line, amount_minor: "x" }] }), {
    count: 60,
    lines: [{ id: "t1", day: "2026-11-03", description: "LOJA", amountMinor: -1050 }],
  });
  assert.deepEqual(editedLines({ edited_lines: [line] }).count, 1);
  assert.deepEqual(editedLines(null), { count: 0, lines: [] });
});
