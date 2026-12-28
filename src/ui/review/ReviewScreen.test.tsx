import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { act, createElement } from "react";

import { refused, type Failure } from "../../api/outcome.ts";
import type { RuleSave } from "../../api/ruleEditor.ts";
import type { ReviewCard } from "../../domain/review.ts";
import { createI18n } from "../../i18n/index.ts";
import { actions, answerTo, card, categories, change, finish, inbox, key, plain, press, recording, scopes, screen, settle, type Bundle, type Given } from "../../test/review.tsx";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, nameOf, resize, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { SETTLE_MS } from "./Card.tsx";

function box(host: ParentNode, id: string): HTMLInputElement | null {
  return host.querySelector<HTMLInputElement>(`tr[data-row='${id}'] input[type='checkbox']`);
}

void test("every picker has a name, on a card and in the table", async () => {
  const view = await renderWithLocale(screen(actions({
    load: () => Promise.resolve({ cards: [card()], scopes, categories }),
  })), "en");
  await settle();
  byRole(view.host, "button", "Joint Default");
  byRole(view.host, "combobox", "What was it?");
  press(view.host, "review-mode-table");
  assert.deepEqual([...view.host.querySelectorAll("td time")].map((date) => date.textContent), ["2024-01-02"]);
  byRole(view.host, "combobox", "Scope, COMPRA LOJA CASA");
  byRole(view.host, "combobox", "Category, COMPRA LOJA CASA");
  view.unmount();
});

void test("the inbox waits, then shows an empty queue", async () => {
  let release: (value: Bundle) => void = () => undefined;
  const pending = await renderWithLocale(
    screen(actions({ load: () => new Promise((done) => { release = done; }) })),
    "pt-PT",
  );
  assert.equal(textByTestId(pending.host, "review-loading").length > 0, true);
  pending.unmount();
  act(() => { release({ cards: [], scopes, categories }); });
  const empty = await renderWithLocale(
    screen(actions({ load: () => Promise.resolve({ cards: [], scopes, categories }) }), "/review?batch=b1"),
    "en",
  );
  await settle();
  const english = await createI18n("en");
  assert.equal(textByTestId(empty.host, "review-empty").startsWith(english.t("review.empty")), true);
  empty.unmount();
});

void test("confirm registers the line and skip keeps the group together", async () => {
  const confirmed: string[] = [];
  const skipped: string[][] = [];
  const view = await renderWithLocale(
    screen(actions({
        load: () => Promise.resolve({ cards: [card("line", "g1"), card("fee", "g1")], scopes, categories }),
        confirm: (row) => {
          confirmed.push(row.id);
          return Promise.resolve({ ok: true });
        },
        skip: (ids) => {
          skipped.push([...ids]);
          return Promise.resolve({ ok: true });
        },
      })),
    "pt-PT",
  );
  await settle();
  const instance = await createI18n("pt-PT");
  assert.equal(textByTestId(view.host, "review-description"), "COMPRA LOJA CASA");
  assert.equal(textByTestId(view.host, "review-default"), instance.t("review.why_none"));
  assert.equal(textByTestId(view.host, "review-duplicate").startsWith(instance.t("review.duplicate")), true);
  assert.equal(textByTestId(view.host, "review-fees").includes("TAXA TESTE"), true);
  press(view.host, "review-confirm");
  await settle();
  assert.deepEqual(confirmed, ["line"]);
  assert.equal(textByTestId(view.host, "review-empty").startsWith(instance.t("review.empty")), true);
  view.unmount();
  const second = await renderWithLocale(
    screen(actions({
        load: () => Promise.resolve({ cards: [card("line", "g1"), card("fee", "g1")], scopes, categories }),
        skip: (ids) => {
          skipped.push([...ids]);
          return Promise.resolve({ ok: true });
        },
      })),
    "pt-PT",
  );
  await settle();
  press(second.host, "review-skip-duplicate");
  await settle();
  assert.deepEqual(skipped.at(-1), ["line", "fee"]);
  second.unmount();
});

void test("an edited scope is saved before confirm and a new proposal stays on the card", async () => {
  const saved: string[] = [];
  let calls = 0;
  const view = await renderWithLocale(
    screen(actions({
        load: () => {
          calls += 1;
          return Promise.resolve(calls === 1 ? refused(409, "not_found") : { cards: [card()], scopes, categories });
        },
        save: (row) => {
          saved.push(row.parts[0]?.scopeCode ?? "");
          return Promise.resolve(answerTo(row));
        },
        confirm: () => Promise.resolve(refused(409, "proposal_changed", {
          proposal: {
            hash: "c".repeat(64),
            default_scope: false,
            allocations: [{ scope_code: "pessoal", category_code: "varias", amount_minor: -1000, source: "manual" }],
          },
        })),
      })),
    "pt-PT",
  );
  await settle();
  const instance = await createI18n("pt-PT");
  assert.equal(textByTestId(view.host, "review-error").includes(instance.t("errors:not_found")), true);
  press(view.host, "review-retry");
  await settle();
  await settle();
  press(view.host, "review-scope-pessoal");
  press(view.host, "review-confirm");
  await settle();
  await settle();
  assert.deepEqual(saved, ["pessoal"]);
  assert.equal(textByTestId(view.host, "review-changed"), instance.t("review.kept"));
  const held = view.host.querySelector("[data-testid='review-confirm']");
  assert.ok(held instanceof HTMLButtonElement);
  view.unmount();
  const open = card();
  const part = open.parts[0];
  assert.ok(part !== undefined);
  const blocked = await renderWithLocale(
    screen(actions({
        load: () => Promise.resolve({
          cards: [{ ...open, parts: [{ ...part, scopeCode: "" }] }, card("fee")],
          scopes,
          categories,
        }),
    })),
    "en",
  );
  await settle();
  assert.equal(blocked.host.textContent.includes((await createI18n("en")).t("review.hold")), true);
  const save = blocked.host.querySelector("[data-testid='review-confirm']");
  assert.ok(save instanceof HTMLButtonElement);
  assert.equal(save.getAttribute("aria-disabled"), "true");
  const section = blocked.host.querySelector("[data-testid='review-card']");
  assert.ok(section instanceof HTMLElement);
  act(() => {
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }));
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "d", bubbles: true }));
    section.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  assert.equal(textByTestId(blocked.host, "review-description"), "TAXA TESTE");
  press(blocked.host, "review-skip-other");
  await settle();
  blocked.unmount();
});

void test("table mode confirms the selected list through the attestation dialog", async () => {
  const posted: { ids: string[]; total: number }[] = [];
  let loads = 0;
  const view = await renderWithLocale(screen(actions({
    load: () => {
      loads += 1;
      return Promise.resolve({ cards: [plain("line", "g1"), plain("fee", "g1"), plain("other", null, "pessoal")], scopes, categories });
    },
    bulk: (rows, summary) => {
      posted.push({ ids: rows.map((row) => row.id), total: summary.totalCount });
      return Promise.resolve(posted.length === 1 ? refused(409, "attestation_mismatch") : { ok: true });
    },
  })), "pt-PT");
  await settle();
  const instance = await createI18n("pt-PT");
  press(view.host, "review-mode-table");
  assert.equal(textByTestId(view.host, "review-select-list"), instance.t("review.select_list", { count: 3 }));
  press(view.host, "review-select-list");
  assert.equal(box(view.host, "line")?.checked, true);
  assert.equal(box(view.host, "other")?.checked, true);
  assert.equal(textByTestId(view.host, "review-confirm-selected"), instance.t("review.confirm_selected", { count: 3 }));
  press(view.host, "review-confirm-selected");
  await finish();
  assert.equal(textByTestId(view.host, "review-attest").includes(instance.t("review.attest_title")), true);
  change(view.host, "review-table-scope-other", "conjunta");
  assert.equal(textByTestId(view.host, "review-attest-stale"), instance.t("review.attest_stale"));
  const held = view.host.querySelector("[data-testid='review-attest-confirm']");
  assert.equal(held?.getAttribute("aria-disabled"), "true");
  press(view.host, "review-attest-cancel");
  assert.equal(box(view.host, "other"), null);
  press(view.host, "review-confirm-selected");
  await finish();
  press(view.host, "review-attest-confirm");
  await finish();
  assert.equal(textByTestId(view.host, "review-notice"), instance.t("errors:attestation_mismatch"));
  assert.equal(loads, 4);
  press(view.host, "review-select-list");
  press(view.host, "review-confirm-selected");
  await finish();
  press(view.host, "review-attest-confirm");
  await finish();
  assert.deepEqual(posted.at(-1), { ids: ["line", "fee", "other"], total: 3 });
  assert.equal(box(view.host, "line"), null);
  view.unmount();
});

void test("a line that needs thought has no box and opens its card", async () => {
  const view = await inbox(actions({ load: () => Promise.resolve({ cards: [card(), plain("other")], scopes, categories }) }));
  press(view.host, "review-mode-table");
  assert.equal(box(view.host, "line"), null);
  assert.ok(box(view.host, "other") instanceof HTMLInputElement);
  press(view.host, "review-decide-line");
  assert.equal(textByTestId(view.host, "review-description"), "COMPRA LOJA CASA");
  view.unmount();
});

void test("a moved summary, an incomplete group, and an unknown scope are told apart", async () => {
  let reloads = 0;
  const changed = await inbox(actions({
    load: () => {
      reloads += 1;
      const fee = reloads < 3 ? plain("fee", "g1") : { ...plain("fee", "g1"), hash: "c".repeat(64) };
      return Promise.resolve({ cards: [plain("line", "g1"), fee], scopes, categories });
    },
    bulk: () => Promise.resolve(refused(409, "proposal_changed")),
  }));
  const english = await createI18n("en");
  press(changed.host, "review-mode-table");
  press(changed.host, "review-select-list");
  press(changed.host, "review-confirm-selected");
  await finish();
  press(changed.host, "review-attest-confirm");
  await finish();
  assert.equal(textByTestId(changed.host, "review-rows-moved"), english.t("review.rows_moved", { count: 1 }));
  assert.equal(box(changed.host, "line")?.checked, false);
  assert.equal(reloads, 3);
  changed.unmount();
  const incomplete = await inbox(actions({
    load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }),
    bulk: () => Promise.resolve(refused(409, "group_incomplete")),
  }));
  press(incomplete.host, "review-mode-table");
  press(incomplete.host, "review-select-list");
  press(incomplete.host, "review-confirm-selected");
  await finish();
  press(incomplete.host, "review-attest-confirm");
  await finish();
  assert.equal(textByTestId(incomplete.host, "review-notice"), english.t("errors:group_incomplete"));
  incomplete.unmount();
  const missing = await inbox(actions({ load: () => Promise.resolve({ cards: [plain("line", null, "outra")], scopes, categories }) }));
  press(missing.host, "review-mode-table");
  press(missing.host, "review-select-list");
  press(missing.host, "review-confirm-selected");
  await finish();
  assert.equal(textByTestId(missing.host, "review-notice"), english.t("errors:scope_required"));
  assert.ok(missing.host.querySelector("[data-testid='review-attest']") === null);
  missing.unmount();
});

void test("a refused edit keeps the card, and a moved hash with no proposal reads again", async () => {
  let loads = 0;
  let saves = 0;
  const view = await renderWithLocale(
    screen(actions({
        load: () => {
          loads += 1;
          return Promise.resolve({ cards: [card()], scopes, categories });
        },
        save: (row) => {
          saves += 1;
          return Promise.resolve(saves === 1 ? refused(409, "conflict") : answerTo(row));
        },
        confirm: () => Promise.resolve(refused(409, "proposal_changed")),
      })),
    "en",
  );
  await settle();
  const instance = await createI18n("en");
  press(view.host, "review-scope-pessoal");
  press(view.host, "review-confirm");
  await settle();
  await settle();
  assert.equal(textByTestId(view.host, "review-notice"), instance.t("errors:conflict"));
  assert.equal(loads, 1);
  press(view.host, "review-confirm");
  await settle();
  await settle();
  assert.equal(loads, 2);
  view.unmount();
});

void test("a split line lists every part in the table", async () => {
  const open = card();
  const part = open.parts[0];
  assert.ok(part !== undefined);
  const view = await renderWithLocale(
    screen(actions({
        load: () => Promise.resolve({
          cards: [{ ...open, parts: [part, { ...part, scopeCode: "pessoal" }] }],
          scopes,
          categories,
        }),
    })),
    "en",
  );
  await settle();
  press(view.host, "review-mode-table");
  assert.ok(view.host.querySelector("[data-testid='review-table-scope-line']") === null);
  assert.ok(view.host.querySelector("[data-testid='review-table-category-line']") === null);
  assert.equal(view.host.textContent.includes(", "), true);
  view.unmount();
});

void test("a card key leaves the key of a focused control alone", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([card(), card("other")], calls));
  for (const button of ["review-prev", "review-next", "review-skip-duplicate", "review-skip-other", "review-confirm"]) {
    assert.equal(key(view.host, button, "Enter"), true);
  }
  for (const name of ["Enter", "d", "x", "ArrowRight"]) {
    key(view.host, "review-scope-conjunta", name);
    key(view.host, "review-category-0", name);
  }
  await finish();
  assert.deepEqual(calls, []);
  assert.equal(textByTestId(view.host, "review-place"), (await createI18n("en")).t("review.place", { index: 1, total: 2 }));
  view.unmount();
});

void test("card keys still work on the card, and a held key does nothing", async () => {
  const calls: string[] = [];
  mock.timers.enable({ apis: ["Date"] });
  const view = await inbox(recording([card(), card("other")], calls));
  const section = view.host.querySelector("[data-testid='review-card']");
  assert.ok(section instanceof HTMLElement);
  assert.equal(section.getAttribute("tabindex"), "-1");
  assert.equal(key(view.host, "review-confirm", "Enter", true), false);
  key(view.host, "review-card", "Enter", true);
  key(view.host, "review-card", "d", true);
  await finish();
  assert.deepEqual(calls, []);
  key(view.host, "review-card", "d");
  await finish();
  key(view.host, "review-card", "Enter");
  await finish();
  assert.deepEqual(calls, ["skip:line"]);
  mock.timers.tick(SETTLE_MS);
  key(view.host, "review-card", "Enter");
  await finish();
  assert.deepEqual(calls, ["skip:line", "confirm:other:a"]);
  mock.timers.reset();
  view.unmount();
});

void test("a line edited in the table leaves the selection and is saved from its card", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([plain("line"), plain("other")], calls));
  press(view.host, "review-mode-table");
  press(view.host, "review-select-list");
  change(view.host, "review-table-category-line", "lazer");
  assert.equal(box(view.host, "line"), null);
  assert.equal(box(view.host, "other")?.checked, true);
  press(view.host, "review-decide-line");
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line:lazer", "confirm:line:b"]);
  view.unmount();
});

void test("one refused save registers nothing and keeps the edit", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([plain("line", "g1"), plain("fee", "g1")], calls, {
    save: (row) => {
      calls.push(`save:${row.id}`);
      return Promise.resolve(refused(409, "conflict"));
    },
  }));
  change(view.host, "review-category-0", "lazer");
  press(view.host, "review-confirm");
  await finish();
  const instance = await createI18n("en");
  assert.deepEqual(calls, ["save:line"]);
  assert.equal(textByTestId(view.host, "review-notice"), instance.t("errors:conflict"));
  assert.equal(textByTestId(view.host, "review-unsaved"), instance.t("review.unsaved"));
  assert.equal(view.host.querySelector<HTMLSelectElement>("[data-testid='review-category-0']")?.value, "lazer");
  view.unmount();
});

void test("an edited card is saved before confirm after moving away and back", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([card("line"), card("other")], calls));
  press(view.host, "review-next");
  change(view.host, "review-category-0", "lazer");
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:other:lazer", "confirm:other:b"]);
  view.unmount();
});

void test("a fee follows its purchase, and is confirmed as the engine answered", async () => {
  const calls: string[] = [];
  const view = await inbox(recording([plain("line", "g1"), plain("fee", "g1")], calls));
  change(view.host, "review-category-0", "lazer");
  assert.equal(textByTestId(view.host, "review-fees").includes("Leisure"), true);
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line:lazer", "confirm:line:b:fee:b"]);
  view.unmount();
});

void test("the split of a purchase is shown on its fee, and only the purchase is saved", async () => {
  const calls: string[] = [];
  const fee = { ...plain("fee", "g1"), amountMinor: -45 };
  const view = await inbox(recording([plain("line", "g1"), fee], calls));
  press(view.host, "review-split");
  press(view.host, "review-split-add");
  change(view.host, "review-split-scope-1", "pessoal");
  press(view.host, "review-split-equal");
  press(view.host, "review-split-apply");
  assert.equal(textByTestId(view.host, "review-fees").includes("Joint · Other, Personal · Other"), true);
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line:varias", "confirm:line:b:fee:b"]);
  view.unmount();
});

void test("a fee that comes back with other labels is shown before anything is registered", async () => {
  const calls: string[] = [];
  const cards = [plain("line", "g1"), plain("fee", "g1")];
  const view = await inbox(recording(cards, calls, {
    save: (row) => {
      calls.push(`save:${row.id}`);
      return Promise.resolve({ card: { ...row, hash: "b".repeat(64) }, followed: [] });
    },
  }));
  change(view.host, "review-category-0", "lazer");
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line"]);
  assert.equal(textByTestId(view.host, "review-changed").startsWith("TAXA TESTE: "), true);
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:line", "confirm:line:b:fee:a"]);
  view.unmount();
});

void test("the draft cannot be edited while a confirm is being written", async () => {
  const view = await inbox(recording([card("line"), card("other")], [], {
    confirm: () => new Promise(() => undefined),
    bulk: () => new Promise(() => undefined),
  }));
  press(view.host, "review-confirm");
  await finish();
  assert.equal(view.host.querySelector("[data-testid='review-scope-conjunta']")?.getAttribute("aria-disabled"), "true");
  press(view.host, "review-mode-table");
  const category = view.host.querySelector("[data-testid='review-table-category-other']");
  assert.ok(category instanceof HTMLSelectElement);
  assert.equal(category.disabled, true);
  view.unmount();
});

async function openedInbox(overrides: Given) {
  const view = await renderWithLocale(screen(actions(overrides)), "pt-PT");
  await settle();
  return view;
}

/** The fee moved: the engine names it, not the clicked line. */
function movedFee() {
  return refused(409, "proposal_changed", {
    row_id: "fee",
    proposal: { hash: "c".repeat(64), allocations: [{ scope_code: "pessoal", category_code: "varias", amount_minor: -1000, source: "rule", tags: [] }] },
  });
}

function scopeOf(host: ParentNode): string | undefined {
  return host.querySelector("[data-testid^='review-scope-'][aria-pressed='true']")?.getAttribute("data-testid")?.slice("review-scope-".length);
}

const grouped = () => Promise.resolve({ cards: [plain("line", "g1"), plain("fee", "g1")], scopes, categories });

void test("a grouped card confirms with its members, and reloads the row the engine names", async () => {
  const sent: string[] = [];
  let loads = 0;
  const view = await openedInbox({
    load: () => {
      loads += 1;
      return grouped();
    },
    confirm: (head, others) => {
      sent.push(`${head.id}+${(others ?? []).map((item) => item.id).join(",")}`);
      return Promise.resolve(movedFee());
    },
  });
  press(view.host, "review-confirm");
  await settle();
  assert.deepEqual(sent, ["line+fee"]);
  assert.equal(textByTestId(view.host, "review-fees").includes("Pessoal"), true);
  assert.equal(scopeOf(view.host), "conjunta");
  assert.equal(loads, 1);
  view.unmount();
});

void test("a bulk confirm reloads the row the engine names and keeps the queue", async () => {
  let loads = 0;
  const view = await openedInbox({
    load: () => {
      loads += 1;
      return grouped();
    },
    bulk: () => Promise.resolve(movedFee()),
  });
  press(view.host, "review-mode-table");
  press(view.host, "review-select-list");
  press(view.host, "review-confirm-selected");
  await finish();
  press(view.host, "review-attest-confirm");
  await settle();
  assert.equal(view.host.querySelector("[data-testid='review-rows-moved']") !== null, true);
  press(view.host, "review-mode-cards");
  assert.equal(textByTestId(view.host, "review-fees").includes("Pessoal"), true);
  assert.equal(loads, 2);
  view.unmount();
});

void test("a fee without its purchase keeps and saves the labels a person gives it, also after the engine moved it", async () => {
  const calls: string[] = [];
  let answers = 0;
  const view = await inbox(recording([plain("fee", "g1")], calls, {
    confirm: (row, others = []) => {
      calls.push(`confirm:${row.id}:${row.parts[0]?.categoryCode ?? ""}:${String(others.length)}`);
      answers += 1;
      return Promise.resolve(answers === 1 ? movedFee() : { ok: true });
    },
  }));
  change(view.host, "review-category-0", "lazer");
  press(view.host, "review-confirm");
  await finish();
  assert.equal(view.host.querySelector<HTMLSelectElement>("[data-testid='review-category-0']")?.value, "lazer");
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(calls, ["save:fee:lazer", "confirm:fee:lazer:0", "save:fee:lazer", "confirm:fee:lazer:0"]);
  view.unmount();
});

void test("an incomplete group reads the queue again", async () => {
  let loads = 0;
  const view = await openedInbox({
    load: () => {
      loads += 1;
      return grouped();
    },
    confirm: () => Promise.resolve(refused(422, "group_incomplete")),
    skip: () => Promise.resolve(refused(422, "group_incomplete")),
  });
  press(view.host, "review-confirm");
  await settle();
  press(view.host, "review-skip-duplicate");
  await settle();
  assert.equal(loads, 3);
  view.unmount();
});

void test("a line put aside is offered back, and the list of them restores it", async () => {
  const reopened: string[] = [];
  const skipped = { ...plain("old"), skipReason: "not_ours" };
  const went: string[] = [];
  const given = actions({
    page: (_batch, tab) => Promise.resolve({ rows: tab === "aside" ? [skipped] : tab === "decide" ? [plain("line")] : [], next: null }),
    reopen: (id) => {
      reopened.push(id);
      return Promise.resolve({ ok: true });
    },
  });
  const view = await renderWithLocale(screen(given, "/review?batch=b1&tab=aside", went), "en");
  await settle();
  const english = await createI18n("en");
  assert.equal(view.host.textContent.includes(english.t("review.reason_not_ours")), true);
  press(view.host, "review-restore-old");
  await finish();
  assert.deepEqual(reopened, ["old"]);
  view.unmount();
});

void test("every line put aside can be reached, also once the ones that were read are restored", async () => {
  const row = (id: string) => ({ ...plain(id), skipReason: "duplicate" });
  const restored: string[] = [];
  let answers = 0;
  const given = actions({
    page: (_batch, tab, cursor) => {
      if (tab !== "aside") {
        return Promise.resolve({ rows: [], next: null });
      }
      if (cursor === null) {
        // A read that never comes back leaves the page with the rows it has.
        answers += 1;
        const rows = Array.from({ length: 20 }, (_, index) => row(`a${String(index)}`));
        return answers > 1 ? new Promise(() => undefined) : Promise.resolve({ rows, next: "two" });
      }
      return Promise.resolve({ rows: [row(cursor)], next: cursor === "two" ? "three" : null });
    },
    reopen: (id) => {
      restored.push(id);
      return Promise.resolve({ ok: true });
    },
  });
  const view = await renderWithLocale(screen(given, "/review?tab=aside"), "en");
  await finish();
  const more = () => allByRole(view.host, "button", "Load more");
  assert.ok(view.host.querySelector("[data-testid='review-restore-two']") === null);
  act(() => { more()[0]?.click(); });
  await finish();
  const second = view.host.querySelector("[data-testid='review-restore-two']");
  assert.ok(second !== null && document.activeElement === second);
  press(view.host, "review-restore-a0");
  await finish();
  press(view.host, "review-restore-two");
  await finish();
  assert.deepEqual(restored, ["a0", "two"]);
  assert.ok(view.host.querySelector("[data-testid='review-restore-three']") !== null);
  assert.equal(more().length, 0);
  view.unmount();
});

void test("a group that is restored half way asks for the rest only", async () => {
  const group = ["line", "fee", "tax"].map((id) => plain(id, "line"));
  const asked: string[] = [];
  let answers: Record<string, Failure> = { fee: refused(503, "database_unavailable"), tax: refused(409, "conflict") };
  const view = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    load: () => Promise.resolve({ cards: group, scopes, categories }),
    reopen: (id) => {
      asked.push(id);
      return Promise.resolve(answers[id] ?? { ok: true });
    },
  }))), "en");
  await settle();
  key(view.host, "review-card", "x");
  await finish();
  assert.ok(view.host.querySelector("[data-testid='review-empty']") !== null);
  const english = await createI18n("en");
  const undo = () => { press(view.host, "review-undo-line"); return finish(); };
  await undo();
  assert.deepEqual(asked, ["line", "fee"]);
  assert.equal(textByTestId(view.host, "review-card").includes(english.t("errors:database_unavailable")), true);
  answers = { fee: refused(409, "conflict") };
  await undo();
  assert.deepEqual(asked, ["line", "fee", "fee", "tax"]);
  assert.equal(view.host.textContent.includes(english.t("review.restored")), true);
  assert.ok(view.host.querySelector("[data-testid='review-decided']") === null);
  view.unmount();
});

void test("the last line leaves its offer of a rule, what was decided, and an undo that failed on the page", async () => {
  const view = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    load: () => Promise.resolve({ cards: [plain("one"), plain("two")], scopes, categories }),
    confirm: () => Promise.resolve({ ok: true, txnIds: ["t1"] }),
  }))), "en");
  await settle();
  for (let turn = 0; turn < 2; turn += 1) {
    press(view.host, "review-scope-pessoal");
    press(view.host, "review-confirm");
    await finish();
  }
  assert.ok(view.host.querySelector("[data-testid='review-empty']") !== null);
  assert.equal(textByTestId(view.host, "review-rule-offer").includes("loja casa"), true);
  assert.equal(view.host.querySelectorAll("[data-testid='review-decided'] li").length, 2);
  view.unmount();
  const failing = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }),
    reopen: () => Promise.resolve(refused(503, "database_unavailable")),
  }))), "en");
  await settle();
  key(failing.host, "review-card", "x");
  await finish();
  press(failing.host, "toast-action");
  await finish();
  const english = await createI18n("en");
  assert.equal(textByTestId(failing.host, "review-notice"), english.t("errors:database_unavailable"));
  assert.ok(failing.host.querySelector("[data-testid='review-undo-line']") !== null);
  failing.unmount();
});

void test("a split with an amount that cannot be read is not applied", async () => {
  const view = await inbox(actions({ load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }) }));
  press(view.host, "review-split");
  press(view.host, "review-split-add");
  change(view.host, "review-split-scope-1", "pessoal");
  press(view.host, "review-split-equal");
  const field = view.host.querySelector<HTMLInputElement>("[data-testid='review-split-amount-0']");
  assert.ok(field !== null);
  const apply = () => view.host.querySelector("[data-testid='review-split-apply']")?.getAttribute("aria-disabled");
  assert.equal(apply(), null);
  for (const text of ["-7,x", ""]) {
    await write(field, text);
    assert.equal(apply(), "true", text);
    press(view.host, "review-split-apply");
    assert.ok(view.host.querySelector("[data-testid='review-split-form']") !== null);
  }
  await write(field, "-5.00");
  assert.equal(apply(), null);
  view.unmount();
});

void test("the tabs count what is loaded and say when there is more", async () => {
  const given = actions({
    page: (_batch, tab, cursor) => cursor === null
      ? Promise.resolve({ rows: tab === "high" ? [plain("line")] : [], next: tab === "high" ? "more" : null })
      : new Promise(() => undefined),
  });
  const view = await renderWithLocale(screen(given), "en");
  await settle();
  assert.equal(view.host.textContent.includes("High confidence (1+)"), true);
  assert.equal(view.host.textContent.includes("To decide (0)"), true);
  view.unmount();
});

void test("an empty list points to one that has lines", async () => {
  const view = await renderWithLocale(screen(actions({ load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }) }), "/review?tab=high"), "en");
  await settle();
  assert.equal(view.host.querySelector("[data-testid='review-next-list']")?.getAttribute("href"), "/review?tab=decide");
  view.unmount();
});

void test("a possible duplicate is shown beside the registered line until it is said to be another", async () => {
  const view = await inbox(actions({ load: () => Promise.resolve({ cards: [card()], scopes, categories }) }));
  const english = await createI18n("en");
  const compare = textByTestId(view.host, "review-duplicate");
  assert.equal(compare.includes(english.t("review.registered_line")), true);
  assert.deepEqual([...view.host.querySelectorAll(".review-compare strong")].map((item) => item.textContent), ["2024-01-02", "2024-01-01"]);
  press(view.host, "review-two");
  assert.equal(view.host.querySelector("[data-testid='review-duplicate']") === null, true);
  view.unmount();
});

void test("a confirmed line says how it was registered, is listed, and opens", async () => {
  const went: string[] = [];
  const view = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    load: () => Promise.resolve({ cards: [plain("line"), plain("other")], scopes, categories }),
    confirm: () => Promise.resolve({ ok: true, txnIds: ["t1"] }),
  }), "/review", went)), "en");
  await settle();
  press(view.host, "review-confirm");
  await finish();
  const english = await createI18n("en");
  assert.equal(view.host.textContent.includes(english.t("review.registered_as", { label: "Joint · Other" })), true);
  assert.equal(textByTestId(view.host, "review-decided").includes("COMPRA LOJA CASA: Joint · Other"), true);
  assert.equal(document.activeElement?.getAttribute("data-testid"), "review-card");
  assert.equal(textByTestId(view.host, "review-announce").includes("1 of 1"), true);
  press(view.host, "toast-action");
  assert.deepEqual(went, ["/transactions/t1"]);
  view.unmount();
});

void test("U restores what was put aside, and the list of the visit drops it", async () => {
  const reopened: string[] = [];
  const view = await inbox(actions({
    load: () => Promise.resolve({ cards: [plain("line"), plain("other")], scopes, categories }),
    reopen: (id) => {
      reopened.push(id);
      return Promise.resolve({ ok: true });
    },
  }));
  key(view.host, "review-card", "x");
  await finish();
  assert.equal(textByTestId(view.host, "review-decided").includes("Not ours"), true);
  key(view.host, "review-card", "u");
  await finish();
  assert.deepEqual(reopened, ["line"]);
  assert.equal(view.host.querySelector("[data-testid='review-decided']") === null, true);
  view.unmount();
});

void test("keys pick a scope, move to the category, and open the split, and a restored proposal forgets", async () => {
  const saved: string[] = [];
  const view = await inbox(recording([plain("line")], saved));
  const node = view.host.querySelector("[data-testid='review-card']");
  assert.ok(node instanceof HTMLElement);
  act(() => {
    node.dispatchEvent(new KeyboardEvent("keydown", { key: "@", code: "Digit2", shiftKey: true, bubbles: true }));
  });
  assert.equal(scopeOf(view.host), "pessoal");
  press(view.host, "review-revert");
  assert.equal(scopeOf(view.host), "conjunta");
  key(view.host, "review-card", "e");
  assert.equal(document.activeElement?.getAttribute("data-testid"), "review-category-0");
  key(view.host, "review-card", "s");
  assert.ok(view.host.querySelector("[data-testid='review-split-form']") !== null);
  key(view.host, "review-card", "s");
  assert.ok(view.host.querySelector("[data-testid='review-split-form']") === null);
  view.unmount();
});

void test("a split is saved with the line when it is confirmed", async () => {
  const sent: string[] = [];
  const view = await inbox(actions({
    load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }),
    save: (row) => {
      sent.push(row.parts.map((part) => `${part.scopeCode}:${String(part.amountMinor)}`).join("+"));
      return Promise.resolve(answerTo(row));
    },
  }));
  press(view.host, "review-split");
  press(view.host, "review-split-add");
  change(view.host, "review-split-scope-1", "pessoal");
  press(view.host, "review-split-equal");
  press(view.host, "review-split-apply");
  assert.equal(textByTestId(view.host, "review-parts").includes("Personal"), true);
  press(view.host, "review-confirm");
  await finish();
  assert.deepEqual(sent, ["conjunta:-500+pessoal:-500"]);
  view.unmount();
});

void test("the bulk button reads the rows again and unticks the ones that changed or left", async () => {
  let reads = 0;
  const posted: string[][] = [];
  const view = await inbox(actions({
    load: () => {
      reads += 1;
      const cards = reads === 1 ? [plain("one"), plain("two"), plain("three")] : [plain("one"), { ...plain("two"), hash: "c".repeat(64) }];
      return Promise.resolve({ cards, scopes, categories });
    },
    bulk: (rows) => {
      posted.push(rows.map((row) => row.id));
      return Promise.resolve({ ok: true });
    },
  }));
  const english = await createI18n("en");
  press(view.host, "review-mode-table");
  press(view.host, "review-select-list");
  press(view.host, "review-confirm-selected");
  await finish();
  assert.equal(view.host.querySelector("[data-testid='review-attest']") === null, true);
  assert.equal(textByTestId(view.host, "review-rows-moved"), english.t("review.rows_moved", { count: 2 }));
  assert.equal(box(view.host, "one")?.checked, true);
  assert.equal(box(view.host, "two")?.checked, false);
  assert.equal(box(view.host, "three"), null);
  press(view.host, "review-confirm-selected");
  await finish();
  press(view.host, "review-attest-confirm");
  await finish();
  assert.deepEqual(posted, [["one"]]);
  view.unmount();
});

void test("the dialog says what the totals do not", async () => {
  const split = plain("split");
  const part = split.parts[0];
  assert.ok(part !== undefined);
  const view = await inbox(actions({
    load: () => Promise.resolve({
      cards: [plain("line", "g1"), plain("fee", "g1"), { ...split, parts: [{ ...part, amountMinor: -600 }, { ...part, scopeCode: "pessoal", amountMinor: -400 }] }],
      scopes,
      categories,
    }),
  }));
  const english = await createI18n("en");
  press(view.host, "review-mode-table");
  press(view.host, "review-select-list");
  press(view.host, "review-confirm-selected");
  await finish();
  assert.equal(textByTestId(view.host, "review-attest-fees"), english.t("review.attest_fees", { count: 1 }));
  assert.equal(textByTestId(view.host, "review-attest-split"), english.t("review.attest_split", { count: 1 }));
  view.unmount();
});

void test("a moved proposal shows old and new, and an edit of the person stays", async () => {
  const english = await createI18n("en");
  const moved = (scope: string) => refused(409, "proposal_changed", {
    proposal: { hash: "c".repeat(64), allocations: [{ scope_code: scope, category_code: "varias", amount_minor: -1000, source: "history", tags: [] }] },
  });
  const shown = async (answer: Failure, chosen: boolean) => {
    const sent: string[] = [];
    const view = await inbox(actions({
      load: () => Promise.resolve({ cards: [plain("line")], scopes, categories }),
      confirm: (row) => {
        sent.push(row.parts[0]?.scopeCode ?? "");
        return Promise.resolve(sent.length === 1 ? answer : { ok: true });
      },
    }));
    if (chosen) {
      press(view.host, "review-scope-pessoal");
    }
    press(view.host, "review-confirm");
    await finish();
    const text = textByTestId(view.host, "review-changed");
    const scope = scopeOf(view.host);
    view.unmount();
    return { text, scope };
  };
  assert.deepEqual(await shown(moved("pessoal"), false), { text: `${english.t("review.changed")} Joint · Other → Personal · Other`, scope: "pessoal" });
  assert.equal((await shown(moved("conjunta"), false)).text, english.t("review.only_source"));
  assert.deepEqual(await shown(moved("conjunta"), true), { text: english.t("review.kept"), scope: "pessoal" });
});

void test("a line decided by someone else leaves and says so", async () => {
  let reads = 0;
  const view = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    load: () => {
      reads += 1;
      return Promise.resolve({ cards: reads === 1 ? [plain("line"), plain("other")] : [plain("other")], scopes, categories });
    },
    confirm: () => Promise.resolve(refused(409, "conflict")),
  }))), "en");
  await settle();
  press(view.host, "review-confirm");
  await finish();
  const english = await createI18n("en");
  assert.equal(view.host.textContent.includes(english.t("review.already_decided")), true);
  assert.equal(textByTestId(view.host, "review-place"), english.t("review.place", { index: 1, total: 1 }));
  view.unmount();
});

void test("two equal corrections offer a rule, which is saved with the chosen labels", async () => {
  const saved: RuleSave[] = [];
  const went: string[] = [];
  const given = (cards: readonly ReviewCard[]) => actions({
    load: () => Promise.resolve({ cards, scopes, categories }),
    confirm: () => Promise.resolve({ ok: true, txnIds: ["t1"] }),
    createRule: (body) => {
      saved.push(body);
      return Promise.resolve({ id: "r1", version: 1 });
    },
    refreshing: () => Promise.resolve({ waiting: saved.length > 0 }),
  });
  const offered = async () => {
    const view = await renderWithLocale(screen(given([plain("one"), plain("two"), plain("three")]), "/review", went), "en");
    await settle();
    for (let turn = 0; turn < 2; turn += 1) {
      press(view.host, "review-scope-pessoal");
      press(view.host, "review-confirm");
      await finish();
    }
    return view;
  };
  const view = await offered();
  assert.equal(textByTestId(view.host, "review-rule-offer").includes("loja casa"), true);
  press(view.host, "review-rule-create");
  press(view.host, "review-rule-save");
  await finish();
  assert.equal(saved.at(0)?.name, "loja casa");
  // The engine works the other lines out again, so the page waits for them.
  assert.equal(textByTestId(view.host, "review-refresh"), "Working out proposals…");
  assert.deepEqual(saved.at(0)?.action, { type: "classify", category_code: "varias", tags: [], scope_code: "pessoal" });
  assert.equal(view.host.querySelector("[data-testid='review-rule-offer']") === null, true);
  view.unmount();
  saved.length = 0;
  const second = await offered();
  press(second.host, "review-rule-create");
  press(second.host, "review-rule-editor");
  await finish();
  assert.deepEqual(went, ["/rules/new"]);
  second.unmount();
  const third = await offered();
  press(third.host, "review-rule-later");
  assert.equal(third.host.querySelector("[data-testid='review-rule-offer']") === null, true);
  third.unmount();
});

void test("a confirmed selection says how many, lists them, and moves to the next tab", async () => {
  const view = await renderWithLocale(createElement(ToastProvider, null, screen(actions({
    page: (_batch, tab) => Promise.resolve({ rows: tab === "high" ? [plain("line")] : [], next: null }),
  }))), "en");
  await settle();
  press(view.host, "review-mode-table");
  press(view.host, "review-select-list");
  press(view.host, "review-confirm-selected");
  await finish();
  press(view.host, "review-attest-confirm");
  await finish();
  await act(async () => { await new Promise((done) => { setTimeout(done, 5); }); });
  const english = await createI18n("en");
  assert.equal(view.host.textContent.includes(english.t("review.registered_count", { count: 1 })), true);
  assert.equal(document.activeElement?.getAttribute("href"), "/review?tab=decide");
  view.unmount();
});

/** What a node is, for a layout that jsdom does not have. */
function placed(tops: Readonly<Record<string, readonly [number, number]>>) {
  return function rect(this: Element): DOMRect {
    const [top, bottom] = tops[this.getAttribute("data-testid") ?? this.className] ?? [0, 0];
    return { top, bottom, left: 0, right: 0, x: 0, y: top, width: 0, height: bottom - top, toJSON: () => null };
  };
}

void test("on a phone the actions are under More, and a new card leaves no control half under the bar", async (context) => {
  await resize(320);
  const moves: number[] = [];
  context.mock.method(window, "scrollBy", (_: number, by: number) => { moves.push(by); });
  const rect = context.mock.method(window.Element.prototype, "getBoundingClientRect", placed({
    "review-stick": [520, 584], "review-prev": [528, 572], "review-category-0": [500, 544], "review-scope-conjunta": [440, 484],
  }));
  const view = await inbox(actions({ load: () => Promise.resolve({ cards: [plain("line"), plain("next")], scopes, categories }) }));
  const english = await createI18n("en");
  const more = view.host.querySelector("details.review-more");
  assert.equal(more?.querySelector("summary")?.textContent, english.t("review.more"));
  assert.ok(more.querySelector("[data-testid='review-split']") !== null);
  assert.equal(nameOf(view.host.querySelector("[data-testid='review-next']") ?? view.host), english.t("review.next"));
  assert.deepEqual(moves, []);
  press(view.host, "review-skip-duplicate");
  await finish();
  assert.deepEqual(moves, [-20]);
  await resize(320);
  assert.deepEqual(moves, [-20, -20]);
  rect.mock.mockImplementation(placed({ "review-stick": [520, 584], "review-category-0": [520, 564] }));
  await resize(320);
  assert.deepEqual(moves, [-20, -20]);
  view.unmount();
  await resize(1024);
});
