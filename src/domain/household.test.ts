import assert from "node:assert/strict";
import { test } from "node:test";

import {
  adjustedMinor,
  halfOf,
  householdWindow,
  jointHref,
  memberHref,
  memberIdFrom,
  readAdjustments,
  readAdults,
  readJoint,
  readMember,
  readScopeId,
  reportWindow,
  shiftYear,
  spanOf,
} from "./household.ts";

const joint = {
  mode: "corrected",
  group: "month",
  pending: { count: 2, total_minor: -300 },
  periods: [{
    period: "2099-04",
    total_minor: 2000,
    categories: [
      { code: "varias", label: { "pt-PT": "Várias", en: "Other" }, amount_minor: 2000 },
      { amount_minor: 1 },
    ],
    partner: { received_minor: 5000, transferred_minor: 100, expenses_minor: -900, contribution_minor: 4200, share_minor: 1000, difference_minor: 3200 },
    fixed_rate_bp: null,
    discretionary_rate_bp: 1250,
  }, { total_minor: 1 }],
  settlement: { payer: { member_id: "a1", display_name: "Ana" }, partner: { member_id: "a2", display_name: "Rui" }, transfer_minor: -700 },
};

const member = {
  mode: "corrected",
  group: "year",
  pending: { count: 0, total_minor: 0 },
  periods: [{
    period: "2099",
    received_minor: 5000,
    own_minor: 1000,
    share_minor: 500,
    expenses_minor: -1500,
    difference_minor: 3500,
  }],
};

void test("a report window follows the query and refuses a reversed span", () => {
  const now = new Date(2099, 3, 2);
  assert.equal(memberIdFrom("/members/a%201"), "a 1");
  assert.equal(memberIdFrom("/members"), "");
  const year = reportWindow("/joint", now);
  assert.equal(year.from, "2099-01-01");
  assert.equal(year.to, "2099-12-31");
  assert.equal(year.group, "month");
  const asked = reportWindow("/joint?from=2099-02-01&to=2099-06-30&group=semester", now);
  assert.equal(asked.from, "2099-02-01");
  assert.equal(asked.group, "semester");
  assert.equal(reportWindow("/joint?from=2099-06-01&to=2099-01-01", now).from, "2099-01-01");
  assert.equal(shiftYear(year, -1).from, "2098-01-01");
  assert.equal(shiftYear(reportWindow("/joint?from=0001-01-01&to=0001-12-31", now), -1).from, "0001-01-01");
  assert.equal(shiftYear({ from: "9999-01-01", to: "9999-12-31", group: "month" }, 1).from, "9999-01-01");
  assert.equal(jointHref(year), "/joint?from=2099-01-01&to=2099-12-31&group=month");
  assert.equal(memberHref("a 1", year), "/members/a%201?from=2099-01-01&to=2099-12-31&group=month");
});

void test("joint and member documents keep the figures the engine returns", () => {
  const loaded = readJoint(joint);
  assert.ok(loaded !== null);
  assert.equal(loaded.pendingCount, 2);
  assert.equal(loaded.periods.length, 1);
  const period = loaded.periods[0];
  assert.ok(period !== undefined);
  const category = period.categories[0];
  assert.ok(category !== undefined);
  assert.equal(category.label.pt, "Várias");
  assert.deepEqual([period.partner?.contributionMinor, period.fixedRateBp, period.discretionaryRateBp], [4200, null, 1250]);
  assert.deepEqual(loaded.settlement, { payer: { id: "a1", name: "Ana" }, partner: { id: "a2", name: "Rui" }, transferMinor: -700 });
  assert.equal(readJoint({ ...joint, settlement: { payer: {}, partner: null } })?.settlement, null);
  assert.equal(readJoint({ mode: "corrected", group: "month", periods: "no" })?.periods.length, 0);
  const thin = readJoint({ mode: "corrected", group: "month", periods: [{ period: "2099-04", categories: "no" }] })?.periods;
  assert.deepEqual(thin?.map((row) => [row.categories.length, row.partner]), [[0, null]]);
  assert.equal(readJoint({}), null);
  assert.equal(readJoint(null), null);
});

void test("a member document keeps the figures, and a missing rate is not zero", () => {
  const adult = readMember(member);
  assert.ok(adult !== null);
  const row = adult.periods[0];
  assert.ok(row !== undefined);
  assert.equal(row.receivedMinor, 5000);
  assert.equal(row.differenceMinor, 3500);
  assert.equal(row.investedMinor, 0);
  assert.equal(row.investmentRateBp, null);
  assert.equal(readMember({ mode: "corrected", group: "month", periods: [{ received_minor: 1 }] })?.periods.length, 0);
  assert.equal(readMember({ mode: "corrected", group: "month", periods: "no" })?.periods.length, 0);
  assert.equal(readMember({ mode: "corrected" }), null);
});

void test("the adult list keeps active adults", () => {
  const adults = readAdults({
    items: [
      { id: "a1", display_name: "Membro Fixturea", kind: "adult", active: true },
      { id: "c1", display_name: "Criança", kind: "child", active: true },
      { id: "a2", display_name: "Inativo", kind: "adult", active: false },
    ],
  });
  assert.deepEqual(adults, [{ id: "a1", displayName: "Membro Fixturea" }]);
  assert.equal(readAdults({}), null);
  assert.equal(readAdults(null), null);
});

void test("a household page shows one year, and the yearly table five", () => {
  assert.deepEqual(householdWindow("2099", "month"), { from: "2099-01-01", to: "2099-12-31", group: "month" });
  assert.deepEqual(householdWindow("2099", "year"), { from: "2095-01-01", to: "2099-12-31", group: "year" });
  assert.equal(householdWindow("0002", "year").from, "0001-01-01");
  assert.deepEqual(spanOf("2099"), { from: "2099-01-01", to: "2099-12-31" });
  assert.deepEqual(spanOf("2099-H1"), { from: "2099-01-01", to: "2099-06-30" });
  assert.deepEqual(spanOf("2099-H2"), { from: "2099-07-01", to: "2099-12-31" });
  assert.deepEqual(spanOf("2099-02"), { from: "2099-02-01", to: "2099-02-28" });
  assert.deepEqual(halfOf("2099-H2"), { year: "2099", half: 2 });
  assert.equal(halfOf("2099-12"), null);
});

void test("adjustments add up in the direction of the transfer, through the last day", () => {
  const row = { id: "x1", entry_date: "2099-03-01", label: "Frigorífico", amount_minor: 500, payer_member_id: "a2", payee_member_id: "a1" };
  const rows = readAdjustments({ items: [
    row,
    { ...row, id: "x2", amount_minor: 200, payer_member_id: "a1", payee_member_id: "a2" },
    { ...row, id: "x3", amount_minor: 9000, entry_date: "2100-01-01" },
    { ...row, id: "x4", amount_minor: 9000, payer_member_id: "c1" },
    { label: "no id" },
  ] });
  assert.ok(rows !== null);
  assert.equal(rows.length, 4);
  const settlement = { payer: { id: "a1", name: "Ana" }, partner: { id: "a2", name: "Rui" }, transferMinor: 0 };
  assert.equal(adjustedMinor(rows, settlement, "2099-12-31"), 300);
  assert.equal(readAdjustments({}), null);
});

void test("the scope of a report is the joint one, or the one of the adult", () => {
  const scopes = { items: [{ id: "s0", kind: "joint", member_id: null }, { id: "s1", kind: "personal", member_id: "a1" }] };
  assert.equal(readScopeId(scopes, null), "s0");
  assert.equal(readScopeId(scopes, "a1"), "s1");
  assert.equal(readScopeId(scopes, "a9"), "");
  assert.equal(readScopeId(null, null), "");
});
