import assert from "node:assert/strict";
import { test } from "node:test";

import { jobState } from "./job.ts";
import { incomeBody, parseMonths, passwordFault, readClassifier, readIncomes, SETTINGS_TABS, settingsHref, settingsTab, withIncome, type Income } from "./settings.ts";

const INCOME: Income = { label: "Salário teste", monthlyMinor: 100_000, months: 14, from: "2098-01-01" };

void test("each part of the settings has its own address", () => {
  assert.deepEqual(SETTINGS_TABS.map((tab) => settingsTab(settingsHref(tab))), SETTINGS_TABS);
  assert.equal(settingsTab("/settings"), "profile");
});

void test("the incomes are read with the newest first", () => {
  const later = { ...INCOME, from: "2099-01-01" };
  assert.deepEqual(readIncomes({ items: [incomeBody(INCOME), incomeBody(later), { label: "x", monthly_minor: 1.5 }] }), [later, INCOME]);
  assert.equal(readIncomes({}), null);
  assert.equal(readIncomes(null), null);
});

void test("an income takes the place of the one with its first day", () => {
  const other = { ...INCOME, from: "2099-01-01" };
  assert.deepEqual(withIncome([INCOME, other], INCOME.from, { ...INCOME, label: "Novo" }).map(({ label }) => label), ["Salário teste", "Novo"]);
  assert.deepEqual(withIncome([INCOME], "", other), [INCOME, other]);
  assert.deepEqual(withIncome([INCOME, other], other.from, null), [INCOME]);
  assert.deepEqual(["14", " 1 ", "24", "0", "25", "1.5", ""].map(parseMonths), [14, 1, 24, null, null, null, null]);
});

void test("a share that was not measured is null", () => {
  const body = { version: "v1", trained_at: "2099-01-02T03:04:05Z", n_samples: 120, metrics: { scope_top1: "0.9142", label_top1: "1.2", label_top3: "" } };
  assert.deepEqual(readClassifier(body), { version: "v1", trainedAt: "2099-01-02T03:04:05Z", samples: 120, shares: { scope: 9142, label: null, three: null } });
  assert.deepEqual(readClassifier({ ...body, metrics: null })?.shares, { scope: null, label: null, three: null });
  assert.equal(readClassifier({ ...body, n_samples: "x" }), null);
  assert.equal(readClassifier({ ...body, trained_at: null }), null);
  assert.equal(readClassifier(null), null);
});

void test("a new password is long enough and written twice", () => {
  assert.equal(passwordFault("eleven char", "eleven char"), "short");
  assert.equal(passwordFault("twelve chars", "twelve char"), "different");
  assert.equal(passwordFault("twelve chars", "twelve chars"), null);
});

void test("a job that failed once still waits, because it is tried again", () => {
  assert.deepEqual(["queued", "running", "failed", "done", "dead"].map(jobState), ["waiting", "waiting", "waiting", "done", "dead"]);
});
