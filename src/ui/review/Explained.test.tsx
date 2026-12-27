import assert from "node:assert/strict";
import { test } from "node:test";

import { act } from "react";

import { refused } from "../../api/outcome.ts";
import type { ReviewCard } from "../../domain/review.ts";
import type { ProposalWhy } from "../../domain/reviewWhy.ts";
import { createI18n } from "../../i18n/index.ts";
import { actions, categories, change, finish, inbox, plain, press, recording, scopes } from "../../test/review.tsx";
import { textByTestId } from "../../test/render.tsx";
import { byRole } from "../../test/roles.ts";

const guesses = [
  { categoryCode: "lazer", subcategoryCode: "cinema", percent: 62 },
  { categoryCode: "varias", subcategoryCode: null, percent: 21 },
];

const NOTHING: ProposalWhy = { step: "", linker: "", rule: null, history: null, percent: null, guesses: [] };

function line(why: Partial<ProposalWhy>, over: Partial<ReviewCard> = {}): ReviewCard {
  return { ...plain("line"), batchId: "b1", why: { ...NOTHING, ...why }, ...over };
}

function digit(host: ParentNode, place: number): void {
  const node = host.querySelector("[data-testid='review-card']");
  assert.ok(node instanceof HTMLElement);
  act(() => {
    node.dispatchEvent(new KeyboardEvent("keydown", { key: String(place), code: `Digit${String(place)}`, bubbles: true }));
  });
}

void test("the best guesses are buttons with keys, and picking one confirms nothing", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([line({ step: "model", percent: 62, guesses })], calls));
  await finish();
  const first = byRole(view.host, "button", "Leisure › Films 62%");
  const second = byRole(view.host, "button", "Other 21%");
  assert.deepEqual([first.getAttribute("aria-pressed"), second.getAttribute("aria-pressed")], ["false", "true"]);
  digit(view.host, 1);
  assert.equal(first.getAttribute("aria-pressed"), "true");
  assert.equal(byRole(view.host, "combobox", "Subcategory") instanceof HTMLSelectElement, true);
  assert.deepEqual(calls, []);
  digit(view.host, 3);
  press(view.host, "review-guess-1");
  assert.equal(second.getAttribute("aria-pressed"), "true");
  change(view.host, "review-category-0", "lazer");
  change(view.host, "review-subcategory", "cinema");
  assert.equal(first.getAttribute("aria-pressed"), "true");
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line:lazer", "confirm:line:b"]);
  view.unmount();
});

void test("the reason is one sentence for each step", async () => {
  const instance = await createI18n("en");
  const cases: readonly (readonly [Partial<ProposalWhy>, string])[] = [
    [{ step: "history", history: { same: 11, total: 12 } }, instance.t("review.why_history", { same: 11, total: 12 })],
    [{ step: "model", percent: 62 }, instance.t("review.why_model", { percent: 62 })],
    [{ step: "linker", linker: "refund" }, instance.t("review.why_purchase")],
    [{ step: "linker", linker: "card_settlement" }, instance.t("review.why_settlement")],
    [{ step: "linker", linker: "cash_withdrawal" }, instance.t("review.why_withdrawal")],
    [{ step: "manual" }, instance.t("review.why_manual")],
    [{ step: "history" }, instance.t("review.why", { source: instance.t("review.source_rule") })],
    [{ step: "legacy" }, instance.t("review.why", { source: instance.t("review.source_rule") })],
  ];
  for (const [why, text] of cases) {
    const view = await inbox(recording([line(why)], []));
    assert.equal(textByTestId(view.host, "review-why"), text);
    view.unmount();
  }
});

void test("the card names the account, links the rule, and says that a line is often split", async () => {
  const view = await inbox(recording([line({ step: "rule", rule: { id: "r1", name: "Supermercado" } }, { splitHint: true })], []));
  assert.equal(textByTestId(view.host, "review-date"), "2024-01-02 · Conta Casa");
  assert.equal(byRole(view.host, "link", "Supermercado").getAttribute("href"), "/rules/r1");
  assert.equal(textByTestId(view.host, "review-split-hint"), "This is often split.");
  press(view.host, "review-scope-pessoal");
  assert.equal(textByTestId(view.host, "review-why"), "Why: chosen by a person.");
  view.unmount();
});

void test("subcategories that cannot be read leave the code and offer another try", async () => {
  let reads = 0;
  const view = await inbox(actions({
    load: () => Promise.resolve({ cards: [line({ step: "model", percent: 62, guesses })], scopes, categories }),
    subcategories: () => {
      reads += 1;
      return Promise.resolve(refused(503, "database_unavailable"));
    },
  }));
  await finish();
  byRole(view.host, "button", "Leisure › cinema 62%");
  const before = reads;
  press(view.host, "review-subcategory-retry");
  await finish();
  assert.ok(reads > before);
  view.unmount();
});
