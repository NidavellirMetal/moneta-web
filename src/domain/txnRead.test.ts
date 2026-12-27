import assert from "node:assert/strict";
import { test } from "node:test";

import type { SplitState } from "./split.ts";
import { allocationSave, type AllocationSave } from "./txnDraft.ts";
import { barePath, listPath, monthLinesHref, txnId } from "./txnPath.ts";
import { labelText, partSource, readCatalog, readSubcategories, readTotals, readTxnDetail, readTxnPage, splitFrom, type TxnDetail } from "./txnRead.ts";

const line = {
  id: "line-1",
  account_id: "acc",
  value_date: "2024-01-02",
  merchant_key: "LOJA CASA",
  txn_type: "expense",
  amount_minor: -1000,
  currency: "EUR",
  confirmed_at: "2024-01-03T00:00:00",
  booking_date: "2024-01-02",
  description: "COMPRA LOJA CASA",
  confirmed_by: "user-1",
  allocations: [{
    id: "part-1",
    amount_minor: -1000,
    scope_id: "s1",
    category_id: "c1",
    subcategory_id: null,
    note: "",
    source: "rule",
    tags: ["t1"],
  }],
  links: [{ id: "link-1", link_type: "fx_fee", from_txn_id: "line-9", to_txn_id: "line-1" }],
  audit: [{ id: 1, at: "2024-01-03T00:00:00", action: "confirm", user_id: "user-1" }],
};

function opened(value: unknown): TxnDetail {
  const detail = readTxnDetail(value);
  assert.ok(detail !== null);
  return detail;
}

function at<T>(items: readonly T[]): T {
  const item = items[0];
  assert.ok(item !== undefined);
  return item;
}

void test("a page keeps rows that have an id", () => {
  const page = readTxnPage({ items: [{ ...line, linked: true, notes: "Nota teste" }, { name: "skip" }, "nope"], next_cursor: "" });
  assert.equal(page.items.length, 1);
  assert.deepEqual({ ...at(page.items), allocations: at(page.items).allocations.length }, {
    id: "line-1",
    accountId: "acc",
    valueDate: "2024-01-02",
    description: "COMPRA LOJA CASA",
    merchantKey: "LOJA CASA",
    txnType: "expense",
    amountMinor: -1000,
    currency: "EUR",
    confirmedAt: "2024-01-03T00:00:00",
    confirmedBy: "user-1",
    notes: "Nota teste",
    linked: true,
    allocations: 1,
  });
  assert.deepEqual(at(at(page.items).allocations), {
    id: "part-1",
    amountMinor: -1000,
    scopeId: "s1",
    categoryId: "c1",
    subcategoryId: null,
    beneficiaryId: null,
    note: "",
    source: "rule",
    tagIds: ["t1"],
  });
  assert.equal(at(page.items).merchantKey, "LOJA CASA");
  assert.equal(page.nextCursor, null);
  assert.equal(readTxnPage({ items: [line], next_cursor: "cursor-1" }).nextCursor, "cursor-1");
  assert.equal(readTxnPage(null).items.length, 0);
});

void test("a detail drops a missing id and keeps a partial part", () => {
  const detail = opened(line);
  assert.equal(detail.description, "COMPRA LOJA CASA");
  assert.deepEqual(at(detail.links), { id: "link-1", linkType: "fx_fee", fromId: "line-9", toId: "line-1" });
  assert.deepEqual(at(detail.audit), { id: "1", at: "2024-01-03T00:00:00", action: "confirm", userId: "user-1" });
  assert.equal(at(detail.allocations).subcategoryId, null);
  assert.equal(readTxnDetail(null), null);
  assert.equal(readTxnDetail({ id: "" }), null);
  assert.equal(readTxnDetail({ pending: 1 }), null);
  const odd = opened({
    id: "line-2",
    amount_minor: 1.5,
    allocations: [null, { id: "part-2", subcategory_id: "sub-1", tags: ["t1", 4] }],
    links: null,
    audit: [null, { action: "edit" }],
  });
  assert.equal(odd.amountMinor, 0);
  assert.equal(at(odd.allocations).subcategoryId, "sub-1");
  assert.deepEqual(at(odd.allocations).tagIds, ["t1"]);
  assert.equal(odd.links.length, 0);
  assert.equal(at(odd.audit).action, "edit");
  const bare = opened({ id: "line-3", allocations: "no", links: "no", audit: "no" });
  assert.equal(bare.allocations.length, 0);
  assert.equal(bare.links.length, 0);
  assert.equal(bare.audit.length, 0);
  const untagged = opened({ id: "line-4", allocations: [{ id: "part-3", tags: "no" }] });
  assert.equal(at(untagged.allocations).tagIds.length, 0);
});

void test("labels fall back and unknown tags block a round trip", () => {
  const catalog = readCatalog(
    { items: [{ id: "acc", name: "Conta" }] },
    { items: [{ id: "s1", code: "conjunta", label: { "pt-PT": "Conjunta", en: "Joint" } }] },
    { items: [{ id: "c1", code: "varias", label: { "pt-PT": "Várias" } }] },
    { items: [{ id: "t1", name: "viagemteste" }, { name: "skip" }] },
    { items: [{ id: "m1", display_name: "Pessoa Teste" }] },
  );
  assert.deepEqual(catalog.members, [{ id: "m1", name: "Pessoa Teste" }]);
  assert.equal(labelText(at(catalog.scopes).label, "en"), "Joint");
  assert.equal(labelText(at(catalog.categories).label, "en"), "Várias");
  assert.equal(labelText({ pt: "Conjunta", en: "" }, "pt-PT"), "Conjunta");
  assert.equal(partSource("legacy"), "legacy");
  assert.equal(partSource("other"), "manual");
  const detail = opened(line);
  const split = splitFrom(detail, new Map([["t1", "viagemteste"]]));
  assert.equal(at(at(split.rows).tagNames), "viagemteste");
  assert.equal(at(split.rows).tagsKnown, true);
  assert.equal(at(splitFrom(detail, new Map()).rows).tagsKnown, false);
});

void test("transaction paths keep the list and one id", () => {
  assert.equal(barePath("/transactions?q=a"), "/transactions");
  assert.equal(barePath("/transactions"), "/transactions");
  assert.equal(txnId("/transactions"), null);
  assert.equal(txnId("/transactions/"), null);
  assert.equal(txnId("/transactions/line-1/extra"), null);
  assert.equal(txnId("/transactions/line-1"), "line-1");
  assert.equal(listPath(), "/transactions");
  assert.equal(monthLinesHref("2099-02", "c1"), "/transactions?from=2099-02-01&to=2099-02-28&category=c1");
  assert.equal(monthLinesHref("2099-12", undefined), "/transactions?from=2099-12-01&to=2099-12-31");
});

function state(): SplitState {
  return {
    total: -1000,
    nextKey: 1,
    mode: "amount",
    rows: [{
      key: "part-1",
      amountMinor: -1000,
      scopeId: "s1",
      categoryId: "c1",
      subcategoryId: null,
      beneficiaryId: null,
      tagNames: ["viagemteste"],
      tagsKnown: true,
      note: "Nota teste",
      source: "rule",
      percent: 0,
    }],
  };
}

const scopes = [{ id: "s1", code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }];
const categories = [{ id: "c1", code: "varias", label: { pt: "Várias", en: "" } }];
const tags = [{ id: "t1", name: "viagemteste" }];
const LABELS = { scopes, categories, tags, subcategories: [{ id: "u1", code: "farmacia", label: { pt: "Farmácia", en: "" } }], known: new Set(["c1"]) };

function outcome(save: AllocationSave): string {
  return save.ok ? "ok" : save.reason;
}

void test("a matching split is saved without an attestation", () => {
  const base = state();
  const saved = allocationSave(base, base.rows, LABELS);
  assert.equal(outcome(saved), "ok");
  if (saved.ok) {
    assert.equal(saved.attestation, null);
    assert.equal(at(saved.allocations).note, "Nota teste");
    assert.equal(at(saved.allocations).source, "rule");
  }
});

void test("a part keeps its subcategory and its person", () => {
  const base = state();
  const row = { ...at(base.rows), subcategoryId: "u1", beneficiaryId: "m1", note: "" };
  const saved = allocationSave({ ...base, rows: [row] }, base.rows, LABELS);
  assert.ok(saved.ok);
  assert.deepEqual(saved.allocations, [{
    scope_code: "conjunta", category_code: "varias", subcategory_code: "farmacia", beneficiary_id: "m1",
    tags: ["viagemteste"], amount_minor: -1000, note: null, source: "rule",
  }]);
});

void test("a save is refused when the parts cannot be replaced", () => {
  const base = state();
  const seed = at(base.rows);
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, subcategoryId: "u1" }] }, base.rows, { ...LABELS, known: new Set<string>() })), "subcategory");
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, amountMinor: -400 }] }, base.rows, LABELS)), "remainder");
  assert.equal(outcome(allocationSave(
    { ...base, rows: [{ ...seed, amountMinor: 1000 }, { ...seed, key: "part-2", amountMinor: -2000 }] },
    base.rows,
    LABELS,
  )), "sign");
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, tagsKnown: false }] }, base.rows, LABELS)), "tag");
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, scopeId: "missing", note: "" }] }, base.rows, LABELS)), "label");
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, tagNames: ["missing"] }] }, base.rows, LABELS)), "tag");
  assert.equal(outcome(allocationSave({ ...base, rows: [{ ...seed, subcategoryId: "gone" }] }, base.rows, LABELS)), "label");
  assert.equal(outcome(allocationSave({ ...base, mode: "percent" }, base.rows, LABELS)), "percent");
  const empty = [{ id: "c1", code: "", label: { pt: "Várias", en: "" } }];
  assert.equal(outcome(allocationSave(base, base.rows, { ...LABELS, categories: empty })), "label");
});

void test("a scope move sends an attestation", () => {
  const base = state();
  const seed = at(base.rows);
  const moved = allocationSave(
    { ...base, rows: [{ ...seed, scopeId: "s2" }] },
    base.rows,
    { ...LABELS, scopes: [...scopes, { id: "s2", code: "pessoal", label: { pt: "Pessoal", en: "Personal" } }] },
  );
  assert.equal(outcome(moved), "ok");
  if (moved.ok && moved.attestation !== null) {
    assert.equal(moved.attestation.total_count, 1);
    assert.equal(at(moved.attestation.by_scope).scope_id, "s2");
  }
});

void test("a page of subcategories keeps the rows with an id and a code", () => {
  const page = readSubcategories({
    items: [
      { id: "u1", category_id: "c1", code: "super", label: { "pt-PT": "Supermercado", en: "Groceries" }, active: true },
      { id: "u2", category_id: "c1", code: "talho", label: { "pt-PT": "Talho" }, active: false },
      { id: "u3" },
      null,
    ],
    next_cursor: "more",
  });
  assert.deepEqual(page, {
    rows: [
      { id: "u1", categoryId: "c1", code: "super", label: { pt: "Supermercado", en: "Groceries" }, active: true },
      { id: "u2", categoryId: "c1", code: "talho", label: { pt: "Talho", en: "" }, active: false },
    ],
    next: "more",
  });
  assert.deepEqual(readSubcategories({ items: [], next_cursor: null }), { rows: [], next: null });
  assert.equal(readSubcategories({}), null);
  assert.equal(readSubcategories(null), null);
});

void test("the totals of a list are whole numbers or absent", () => {
  assert.deepEqual(readTotals({ count: 2, total_minor: -8460 }), { count: 2, totalMinor: -8460 });
  assert.equal(readTotals({ count: 2 }), null);
  assert.equal(readTotals({ count: 2.5, total_minor: 1 }), null);
  assert.equal(readTotals(null), null);
});
