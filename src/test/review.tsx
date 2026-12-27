/** A queue of invented lines, and what a test does with it. */

import assert from "node:assert/strict";

import { act, createElement } from "react";

import type { Failure } from "../api/outcome.ts";
import type { ReviewActions, ReviewCatalog, Saved } from "../api/review.ts";
import { withParts, type ReviewCard } from "../domain/review.ts";
import { ReviewScreen } from "../ui/review/ReviewScreen.tsx";
import { renderWithLocale } from "./render.tsx";

const hash = "a".repeat(64);

export function card(id = "line", groupId: string | null = null, scope = "conjunta"): ReviewCard {
  return {
    id,
    groupId,
    description: id === "fee" ? "TAXA TESTE" : "COMPRA LOJA CASA",
    valueDate: "2024-01-02",
    amountMinor: -1000,
    currency: "EUR",
    hash,
    band: id === "fee" ? "medium" : "high",
    defaultScope: id === "line",
    duplicateOf: id === "line" ? "row-9" : null,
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
    ...(groupId === null ? {} : followed(id)),
  };
}

function followed(id: string): Partial<ReviewCard> {
  return id === "fee" ? { followsId: "line" } : {};
}

/** The answer to an edit: the line with a new hash, and the fees that took its labels. */
export function answerTo(row: ReviewCard, cards: readonly ReviewCard[] = []): Saved {
  const [card = row, ...followed] = withParts(cards, row, row.parts).map((item) => ({ ...item, hash: "b".repeat(64) }));
  return { card, followed };
}

export const scopes = [{ id: "s1", code: "conjunta", label: { pt: "Conjunta", en: "Joint" } }, { id: "s2", code: "pessoal", label: { pt: "Pessoal", en: "Personal" } }];
export const categories = [{ id: "c1", code: "varias", label: { pt: "Várias", en: "Other" } }];
const two = [...categories, { id: "c2", code: "lazer", label: { pt: "Lazer", en: "Leisure" } }];

/** What a queue holds. Every line is in the list to decide, so the card opens first. */
export interface Bundle {
  readonly cards: readonly ReviewCard[];
  readonly scopes: ReviewCatalog["scopes"];
  readonly categories: ReviewCatalog["categories"];
}

export type Given = Partial<ReviewActions> & { readonly load?: () => Promise<Bundle | Failure> };

const registeredLine = {
  id: "row-9",
  accountId: "a1",
  valueDate: "2024-01-01",
  merchantKey: "loja casa",
  txnType: "card",
  amountMinor: -1000,
  currency: "EUR",
  confirmedAt: "2024-01-02T10:00:00Z",
  bookingDate: "2024-01-01",
  description: "COMPRA LOJA CASA",
  confirmedBy: "u1",
  notes: "",
  linked: false,
  allocations: [],
  links: [],
  audit: [],
};

export function actions({ load, ...overrides }: Given = {}): ReviewActions {
  const read = load ?? (() => Promise.resolve({ cards: [card(), card("fee", "g1"), card("line", "g1")], scopes, categories }));
  return {
    catalog: () => Promise.resolve({ scopes, categories: two, accounts: new Map([["b1", "Conta Casa"]]) }),
    refreshing: () => Promise.resolve({ waiting: false }),
    subcategories: (categoryId) => Promise.resolve({
      rows: categoryId === "c2" ? [{ id: "u1", categoryId, code: "cinema", label: { pt: "Cinema", en: "Films" } }] : [],
    }),
    page: async (_batch, tab) => {
      if (tab !== "decide") {
        return { rows: [], next: null };
      }
      const value = await read();
      return "cards" in value ? { rows: value.cards, next: null } : value;
    },
    original: () => Promise.resolve(registeredLine),
    ruleFrom: () => Promise.resolve({ draft: { match: { field: "description", op: "contains", value: "loja casa" }, action: { type: "classify", category_code: "varias", tags: [] } } }),
    createRule: () => Promise.resolve({ id: "r1", version: 1 }),
    reopen: () => Promise.resolve({ ok: true }),
    confirm: () => Promise.resolve({ ok: true }),
    skip: () => Promise.resolve({ ok: true }),
    save: (row) => Promise.resolve(answerTo(row)),
    bulk: () => Promise.resolve({ ok: true }),
    ...overrides,
  };
}

export function screen(given: ReviewActions, path = "/review", went: string[] = []) {
  return createElement(ReviewScreen, { path, actions: given, onNavigate: (to: string) => { went.push(to); } });
}

/** A line with nothing to think about, so that the table can select it. */
export function plain(id: string, groupId: string | null = null, scope = "conjunta"): ReviewCard {
  return { ...card(id, groupId, scope), defaultScope: false, duplicateOf: null };
}

export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

export function press(host: ParentNode, testId: string): void {
  const node = host.querySelector(`[data-testid='${testId}']`);
  assert.ok(node instanceof HTMLButtonElement);
  act(() => {
    node.click();
  });
}

export function change(host: ParentNode, testId: string, value: string): void {
  const node = host.querySelector(`[data-testid='${testId}']`);
  assert.ok(node instanceof HTMLSelectElement);
  act(() => {
    node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

/** A key as the browser sends it. False means the page took the native action. */
export function key(host: ParentNode, testId: string, name: string, repeat = false): boolean {
  const node = host.querySelector(`[data-testid='${testId}']`);
  assert.ok(node instanceof HTMLElement);
  let allowed = true;
  act(() => {
    allowed = node.dispatchEvent(new KeyboardEvent("keydown", { key: name, repeat, bubbles: true, cancelable: true }));
  });
  return allowed;
}

/** Every write, in order, as `save:<id>:<category>` or `<call>:<id>:<hash>`. */
export function recording(cards: readonly ReviewCard[], calls: string[], overrides: Given = {}): ReviewActions {
  return actions({
    load: () => Promise.resolve({ cards, scopes, categories }),
    save: (row) => {
      calls.push(`save:${row.id}:${row.parts[0]?.categoryCode ?? ""}`);
      return Promise.resolve(answerTo(row, cards));
    },
    confirm: (row, others = []) => {
      calls.push(["confirm", row.id, row.hash.slice(0, 1), ...others.map((other) => `${other.id}:${other.hash.slice(0, 1)}`)].join(":"));
      return Promise.resolve({ ok: true });
    },
    skip: (ids) => {
      calls.push(`skip:${ids.join(",")}`);
      return Promise.resolve({ ok: true });
    },
    bulk: (rows) => {
      calls.push(`bulk:${rows.map((row) => `${row.id}:${row.hash.slice(0, 1)}`).join(",")}`);
      return Promise.resolve({ ok: true });
    },
    ...overrides,
  });
}

export async function inbox(given: ReviewActions) {
  const view = await renderWithLocale(screen(given), "en");
  await settle();
  return view;
}

export async function finish(): Promise<void> {
  for (let turn = 0; turn < 8; turn += 1) {
    await settle();
  }
}
