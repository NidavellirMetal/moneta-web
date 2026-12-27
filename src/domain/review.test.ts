import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyProposal,
  batchPending,
  canConfirm,
  chosenCards,
  codeLabel,
  groupIds,
  heads,
  selectionReady,
  proposalOf,
  readReviewPage,
  refreshWaits,
  reviewBatch,
  sameDraft,
  withLabels,
  withParts,
  type ReviewCard,
} from "./review.ts";

const hash = "a".repeat(64);

function card(id: string, groupId: string | null, scope = "conjunta"): ReviewCard {
  return {
    id,
    groupId,
    description: id === "fee" ? "TAXA TESTE" : "COMPRA LOJA CASA",
    valueDate: "2024-01-02",
    amountMinor: -1000,
    currency: "EUR",
    hash,
    band: "high",
    defaultScope: false,
    duplicateOf: null,
    parts: [{
      scopeCode: scope,
      categoryCode: "varias",
      subcategoryCode: null,
      beneficiaryId: null,
      tags: [],
      amountMinor: -1000,
      note: null,
      source: "rule",
    }],
  };
}

void test("a group is chosen and counted whole", () => {
  const cards = [card("line", "g1"), card("fee", "g1"), card("other", null)];
  assert.deepEqual(heads(cards).map((item) => item.id), ["line", "other"]);
  assert.deepEqual(groupIds(cards, "fee"), ["line", "fee"]);
  assert.deepEqual(groupIds(cards, "missing"), []);
  const picked = new Set(["line", "fee"]);
  assert.equal(selectionReady(cards, picked), true);
  assert.equal(selectionReady(cards, new Set(["line"])), false);
  assert.equal(selectionReady(cards, new Set()), false);
  const many = Array.from({ length: 201 }, (_, index) => card(String(index), null));
  assert.equal(selectionReady(many, new Set(many.map((item) => item.id))), false);
  assert.deepEqual(chosenCards(cards, picked).map((item) => item.id), ["line", "fee"]);
});

void test("a fee has the parts of its purchase in the same ratio, and one with its own labels stays", () => {
  const line = card("line", "g1");
  const [fee, own] = [{ ...card("fee", "g1"), amountMinor: -45, followsId: "line" }, card("own", "g1")];
  const labels = withLabels(line.parts, 0, { categoryCode: "casa", subcategoryCode: "obras" });
  const whole = withParts([line, fee, own], line, labels);
  assert.deepEqual(whole.map((item) => [item.id, item.parts[0]?.subcategoryCode, item.parts[0]?.source]), [["line", "obras", "manual"], ["fee", "obras", "inherited"]]);
  const [part] = line.parts;
  assert.ok(part !== undefined);
  const split = withParts([line, fee], line, [{ ...part, amountMinor: -250 }, { ...part, amountMinor: -750 }, { ...part, amountMinor: 0 }]);
  assert.deepEqual(split[1]?.parts.map((item) => item.amountMinor), [-11, -34]);
  assert.deepEqual(withParts([line, fee], line, [{ ...part, amountMinor: 0 }])[1]?.parts, fee.parts);
});

void test("another category forgets the subcategory, and another scope keeps it", () => {
  const parts = card("line", null).parts.map((part) => ({ ...part, subcategoryCode: "super" }));
  assert.equal(withLabels(parts, 0, { categoryCode: "casa" })[0]?.subcategoryCode, null);
  assert.equal(withLabels(parts, 0, { scopeCode: "pessoal" })[0]?.subcategoryCode, "super");
  assert.equal(withLabels(parts, 1, { scopeCode: "pessoal" })[0]?.source, "rule");
  const line = card("line", null);
  assert.equal(sameDraft({ ...line, parts }, line), false);
});

void test("confirm waits for a hash, a scope, and a matching sum", () => {
  const ready = card("line", null);
  assert.equal(canConfirm(ready), true);
  assert.equal(canConfirm({ ...ready, hash: "short" }), false);
  assert.equal(canConfirm({ ...ready, parts: [] }), false);
  const open = ready.parts[0];
  assert.ok(open !== undefined);
  assert.equal(canConfirm({ ...ready, parts: [{ ...open, scopeCode: "" }] }), false);
  assert.equal(canConfirm({ ...ready, parts: [{ ...open, amountMinor: -400 }] }), false);
  assert.equal(sameDraft(ready, ready), true);
  assert.equal(sameDraft(ready, { ...ready, hash: "b".repeat(64) }), false);
  assert.equal(reviewBatch("/review?batch=b1"), "b1");
  assert.equal(reviewBatch("/review"), "");
});

void test("a line whose owner the engine does not know waits for a choice", () => {
  const [open] = readReviewPage({
    items: [{
      id: "line",
      proposal_hash: hash,
      parsed: { description: "LOJA TESTE", value_date: "2024-01-02", amount_minor: -1000, currency: "EUR" },
      proposal: { allocations: [{ scope_code: null, category_code: "varias", amount_minor: -1000, source: "history", tags: [] }] },
    }],
  });
  assert.ok(open !== undefined);
  assert.equal(open.parts[0]?.scopeCode, "");
  assert.equal(canConfirm(open), false);
  assert.deepEqual(withParts([open], open, withLabels(open.parts, 0, { scopeCode: "pessoal" })).map(canConfirm), [true]);
});

void test("a page keeps rows with an id and a changed proposal replaces the parts", () => {
  const page = readReviewPage({
    items: [{
      id: "line",
      group_id: "",
      confidence_band: "high",
      proposal_hash: hash,
      parsed: { description: "COMPRA LOJA CASA", value_date: "2024-01-02", amount_minor: -1000, currency: "EUR" },
      proposal: {
        default_scope: true,
        possible_duplicate_of: "row-9",
        allocations: [{ scope_code: "conjunta", category_code: "varias", amount_minor: -1000, source: "rule", tags: ["viagemteste", 4] }],
      },
    }, {
      id: "other",
      confidence_band: "nope",
      proposal_hash: hash,
      parsed: { description: "TAXA TESTE", value_date: "2024-01-02", amount_minor: -1000, currency: "EUR" },
      proposal: { allocations: [{ scope_code: "conjunta", category_code: "varias", amount_minor: -1000, source: "rule", tags: [] }] },
    }, { name: "skip" }],
  });
  const loaded = page[0];
  assert.ok(loaded !== undefined);
  assert.equal(loaded.description, "COMPRA LOJA CASA");
  assert.equal(loaded.band, "high");
  assert.equal(page[1]?.band, "");
  assert.equal(loaded.defaultScope, true);
  assert.equal(loaded.duplicateOf, "row-9");
  assert.equal(loaded.parts[0]?.tags[0], "viagemteste");
  assert.equal(readReviewPage(null).length, 0);
  const next = applyProposal(loaded, {
    hash: "b".repeat(64),
    band: "low",
    default_scope: false,
    possible_duplicate_of: "",
    allocations: [{ scope_code: "pessoal", category_code: "varias", amount_minor: -1000, source: "manual" }],
  });
  assert.ok(next !== null);
  assert.equal(next.band, "low");
  assert.equal(applyProposal(next, { hash: "d".repeat(64), allocations: [] })?.band, "low");
  assert.equal(next.parts[0]?.scopeCode, "pessoal");
  assert.equal(next.duplicateOf, null);
  assert.equal(applyProposal(loaded, { hash: "short" }), null);
  assert.equal(batchPending({ batches: [{ batch_id: "b1", count: 2 }, { batch_id: "b2", count: 1 }] }, "b1"), 2);
  assert.equal(batchPending({ batches: [{ batch_id: "b1", count: 2 }] }, ""), 2);
  assert.equal(batchPending(null, ""), 0);
  assert.equal(codeLabel([{ id: "s1", code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }], "conjunta", "en"), "Joint");
  assert.equal(codeLabel([], "conjunta", "pt-PT"), "conjunta");
});

void test("a missing proposal and a fractional amount stay out of the page", () => {
  assert.equal(proposalOf(null), null);
  assert.equal(proposalOf({}), null);
  assert.equal(batchPending({ batches: [null, { count: 1.5 }] }, ""), 0);
  const page = readReviewPage({
    items: [{
      id: "line",
      proposal_hash: hash,
      parsed: { description: "TAXA TESTE", value_date: "2024-01-02", amount_minor: 1.5, currency: "EUR" },
      proposal: { allocations: ["no", null] },
    }],
  });
  assert.equal(page.length, 1);
  const row = page[0];
  assert.ok(row !== undefined);
  assert.equal(row.parts.length, 0);
  assert.equal(row.amountMinor, 0);
});

void test("a hole in the parts does not match the draft", () => {
  const left = card("line", null);
  const right = { ...left, parts: [undefined] as unknown as ReviewCard["parts"] };
  assert.equal(sameDraft(left, right), false);
});

void test("a refresh waits for one batch, or for any", () => {
  const summary = { refresh_pending: true, batches: [{ batch_id: "b1", refresh_pending: false }, { batch_id: "b2", refresh_pending: true }] };
  assert.deepEqual(["", "b1", "b2", "b3"].map((id) => refreshWaits(summary, id)), [true, false, true, false]);
  assert.equal(refreshWaits(null, ""), false);
  assert.equal(refreshWaits({}, "b1"), false);
});
