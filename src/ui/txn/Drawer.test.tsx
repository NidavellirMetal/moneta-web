import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { act, useState } from "react";

import type { LedgerActions, NewLink } from "../../api/ledger.ts";
import { refused } from "../../api/outcome.ts";
import type { LineQuery } from "../../domain/filters.ts";
import type { Locale } from "../../domain/format.ts";
import type { TxnDetail } from "../../domain/txnRead.ts";
import type { AllocationSave } from "../../domain/txnDraft.ts";
import { takeProposal } from "../../domain/workbench.ts";
import { createI18n } from "../../i18n/index.ts";
import { detail, ledger, ME, part, row, trace } from "../../test/lines.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, press, resize, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { TxnScreen } from "./TxnScreen.tsx";

const LINE = "/transactions/line-1";

function Routed({ start, actions, seen }: { readonly start: string; readonly actions: LedgerActions; readonly seen: string[] }) {
  const [path, setPath] = useState(start);
  return (
    <ToastProvider>
      <TxnScreen path={path} actions={actions} me={ME} onNavigate={(next) => { seen.push(next); setPath(next); }} />
    </ToastProvider>
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function open(over: Partial<LedgerActions> = {}, start = LINE, locale: Locale = "pt-PT") {
  const seen: string[] = [];
  const view = await renderWithLocale(<Routed start={start} actions={ledger(over)} seen={seen} />, locale);
  await settle();
  const i18n = await createI18n(locale);
  return { ...view, seen, t: i18n.t.bind(i18n) };
}

function focused(): Element | null {
  return document.activeElement;
}

afterEach(async () => { await resize(1024); });

void test("a line says its labels, its origin, and who did what", async () => {
  const view = await open({
    detail: () => Promise.resolve(detail({
      confirmedBy: "user-2",
      bookingDate: "2099-04-01",
      allocations: [
        part({ subcategoryId: "u1", categoryId: "c2", amountMinor: -600, beneficiaryId: "m1", note: "Metade", tagIds: ["g2", "gone"], source: "rule" }),
        part({ id: "part-2", scopeId: "s2", amountMinor: -400, source: "manual" }),
      ],
      audit: [
        { id: "1", at: "2099-04-03T10:00:00Z", action: "confirm", userId: "user-2" },
        { id: "2", at: "2099-04-04T10:00:00Z", action: "follow", userId: ME },
        { id: "4", at: "2099-04-04T11:00:00Z", action: "note", userId: "user-9" },
        { id: "3", at: "2099-04-05T10:00:00Z", action: "novelty", userId: "" },
      ],
    })),
    subcategories: () => Promise.resolve({ rows: [{ id: "u1", categoryId: "c2", code: "x", label: { pt: "Farmácia", en: "Pharmacy" } }] }),
  });
  const [first, second] = [...byRole(view.host, "region", view.t("title.transaction")).querySelectorAll("[data-testid='txn-parts'] > li")];
  assert.equal(first?.textContent, "Conjunta · Saúde · Farmácia-6,00\u00a0€Para Ana ModeloFérias & SolgoneMetadeClassificação: Regra");
  assert.equal(second?.textContent, "Ana · Várias-4,00\u00a0€Classificação: Manual");
  assert.ok(textByTestId(view.host, "txn-confirmed").startsWith("Confirmado por Rui Exemplo, "));
  assert.ok(textByTestId(view.host, "txn-origin").includes("Data do movimento01/04/2099"));
  assert.ok(textByTestId(view.host, "txn-origin").includes("TipoCompra"));
  const events = [...view.host.querySelectorAll("[data-testid='txn-audit'] > li")].map((item) => item.textContent);
  assert.deepEqual(events.map((text) => text.replace(/\d.*\d/u, "|")), [
    "Confirmado|por Rui Exemplo", "Etiquetas iguais às da compra|por si", "Nota alterada|por outra pessoa", "novelty|pela aplicação",
  ]);
  view.unmount();
});

void test("on a small page the line has the page, and closing it goes back to its row", async () => {
  const view = await open({}, "/transactions?scope=s1");
  await click(byRole(view.host, "link", "LOJA TESTE"));
  await settle();
  assert.equal(view.seen.at(-1), "/transactions/line-1?scope=s1");
  assert.equal(allByRole(view.host, "table").length, 0);
  assert.ok(focused() === byRole(view.host, "heading", view.t("title.transaction")));
  await click(byRole(view.host, "link", view.t("kit.close")));
  assert.equal(view.seen.at(-1), "/transactions?scope=s1");
  assert.ok(focused() === byRole(view.host, "link", "LOJA TESTE"));
  view.unmount();
});

void test("on a wide page the list stays beside the line, and Esc closes it", async () => {
  await resize(1280);
  const lines = () => Promise.resolve({ rows: [row(), row({ id: "line-2", description: "CAFE MODELO" })], next: null });
  const view = await open({ lines }, LINE);
  assert.ok(focused() === document.body);
  assert.equal(byRole(view.host, "link", "LOJA TESTE").getAttribute("aria-current"), "true");
  await click(byRole(view.host, "link", "CAFE MODELO"));
  await settle();
  const heading = byRole(view.host, "heading", view.t("title.transaction"));
  assert.ok(focused() === heading);
  await press(byRole(view.host, "textbox", view.t("txn.note")), "Escape");
  assert.equal(view.seen.length, 1);
  await press(heading, "Escape");
  assert.equal(view.seen.at(-1), "/transactions");
  assert.ok(focused() === byRole(view.host, "link", "CAFE MODELO"));
  view.unmount();
});

void test("a line that does not load can be asked again", async () => {
  let calls = 0;
  const view = await open({
    detail: () => {
      calls += 1;
      return Promise.resolve(calls === 1 ? refused(503, "database_unavailable") : detail());
    },
  });
  assert.ok(textByTestId(view.host, "txn-line-error").includes(view.t("txn.what_line")));
  await click(byRole(view.host, "button", view.t("remote.retry")));
  await settle();
  assert.equal(textByTestId(view.host, "txn-description"), "LOJA TESTE");
  view.unmount();
});

void test("the reason is said in words, and a rule can start from the line", async () => {
  const view = await open({
    explain: () => Promise.resolve({
      trace: trace({
        step: "rule", ruleId: "r1", version: 2, tagRuleIds: ["r2"], historyCount: 4, historyShare: 95, stale: true,
        inactive: [{ id: "r3", name: "Antiga", archived: true }, { id: "r4", name: "Parada", archived: false }],
        scopes: [{ code: "conjunta", percent: 80 }], labels: [{ categoryCode: "varias", subcategoryCode: null, percent: 20 }],
        today: { scopeCode: "ana", categoryCode: "saude" },
      }),
      override: true,
    }),
    prefill: () => Promise.resolve({ draft: { match: {} } }),
  });
  const why = view.host.querySelector("[data-testid='txn-explain']");
  assert.ok(why !== null);
  for (const text of ["Uma regra decidiu.", "Movimentos parecidos: 4. Têm estas etiquetas: 95%.", "O modelo sugeriu: Conjunta 80%, Várias 20%.",
    "A regra Antiga acertaria, mas está arquivada.", "A regra Parada acertaria, mas está desligada.", "As regras de hoje dariam: Ana · Saúde.",
    view.t("txn.stale"), view.t("txn.override")]) {
    assert.ok(why.textContent.includes(text), text);
  }
  assert.equal(byRole(view.host, "link", view.t("txn.open_rule", { version: 2 })).getAttribute("href"), "/rules/r1");
  await click(byRole(view.host, "link", view.t("txn.open_tag_rule", { index: 1 })));
  assert.equal(view.seen.at(-1), "/rules/r2");
  view.unmount();
  const again = await open({ prefill: () => Promise.resolve({ draft: { match: {} } }) });
  await click(byRole(again.host, "button", again.t("txn.create_rule")));
  await settle();
  assert.equal(again.seen.at(-1), "/rules/new");
  assert.deepEqual(takeProposal(), { match: {} });
  again.unmount();
  const closed = await open({ explain: () => Promise.resolve(refused(404, "not_found")), prefill: () => Promise.resolve(refused(409, "rule_invalid")) });
  assert.equal(textByTestId(closed.host, "txn-explain-error"), closed.t("errors:not_found"));
  await click(byRole(closed.host, "button", closed.t("txn.create_rule")));
  await settle();
  assert.equal(textByTestId(closed.host, "txn-explain-prefill"), closed.t("errors:rule_invalid"));
  closed.unmount();
});

void test("a link says what the other line is, and it can be removed", async () => {
  const removed: string[] = [];
  let links: TxnDetail["links"] = [
    { id: "k1", linkType: "fx_fee", fromId: "line-9", toId: "line-1" },
    { id: "k2", linkType: "refund", fromId: "line-1", toId: "line-8" },
    { id: "k3", linkType: "novelty", fromId: "line-1", toId: "line-7" },
  ];
  const view = await open({
    detail: (id) => Promise.resolve(id === "line-1" ? detail({ links }) : id === "line-7" ? refused(404, "not_found") : detail({ id, description: id.toUpperCase(), amountMinor: 250 })),
    unlink: (id, linkId) => {
      removed.push(id, linkId);
      links = [];
      return Promise.resolve({ linked: false });
    },
  });
  const [fee, refund, other] = [...view.host.querySelectorAll("[data-testid='txn-links'] > li")];
  assert.ok(fee instanceof HTMLElement);
  assert.ok(fee.textContent.startsWith(view.t("txn.role_fx_fee_from")));
  assert.ok(refund?.textContent.startsWith(view.t("txn.role_refund_to")));
  assert.ok(other?.textContent.startsWith("novelty"));
  assert.equal(byRole(fee, "link", "02/04/2099 · LINE-9 · +2,50\u00a0€").getAttribute("href"), "/transactions/line-9");
  await click(byRole(fee, "button", view.t("txn.link_remove_name", { line: "02/04/2099 · LINE-9 · +2,50\u00a0€" })));
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("txn.link_remove")));
  await settle();
  assert.deepEqual(removed, ["line-1", "k1"]);
  assert.ok(byRole(view.host, "region", view.t("title.transaction")).textContent.includes(view.t("txn.no_links")));
  view.unmount();
});

void test("another line is found and linked in the right direction", async () => {
  const asked: LineQuery[] = [];
  const added: NewLink[] = [];
  const view = await open({
    lines: (query) => {
      asked.push(query);
      return Promise.resolve({ rows: [row(), row({ id: "line-2", description: "REEMBOLSO", amountMinor: 1000 })], next: null });
    },
    link: (link) => {
      added.push(link);
      return Promise.resolve(added.length === 1 ? refused(409, "conflict") : { linked: true });
    },
  });
  await click(byRole(view.host, "button", view.t("txn.link_add")));
  await settle();
  const dialog = byRole(view.host, "dialog");
  assert.deepEqual(asked.at(-1), { limit: 20, from: "2099-03-26", to: "2099-04-09" });
  const [only, ...rest] = allByRole(dialog, "radio");
  assert.ok(only !== undefined);
  assert.equal(rest.length, 0);
  const search = byRole(dialog, "textbox", view.t("txn.link_search"));
  await write(search, "reembolso");
  await press(search, "Enter");
  await settle();
  assert.deepEqual(asked.at(-1), { limit: 20, q: "reembolso" });
  const save = byRole(dialog, "button", view.t("txn.link_save"));
  await click(save);
  assert.equal(added.length, 0);
  await write(byRole(dialog, "combobox", view.t("txn.link_kind")), "refund_from");
  await click(byRole(dialog, "radio"));
  await click(byRole(dialog, "button", view.t("txn.link_save")));
  await settle();
  assert.ok(dialog.textContent.includes(view.t("errors:conflict")));
  await write(byRole(dialog, "combobox", view.t("txn.link_kind")), "refund_to");
  await click(byRole(dialog, "button", view.t("txn.link_save")));
  await settle();
  assert.deepEqual(added, [
    { linkType: "refund", fromId: "line-2", toId: "line-1" },
    { linkType: "refund", fromId: "line-1", toId: "line-2" },
  ]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  view.unmount();
});

void test("a note is saved without the spaces around it, and an empty one is removed", async () => {
  const sent: (string | null)[] = [];
  const view = await open({
    note: (_id, notes) => {
      sent.push(notes);
      return Promise.resolve(sent.length === 1 ? refused(503, "database_unavailable") : detail({ notes: notes ?? "" }));
    },
  });
  const field = byRole(view.host, "textbox", view.t("txn.note"));
  assert.equal(allByRole(view.host, "button", view.t("txn.note_save")).length, 0);
  await write(field, " Prenda ");
  await click(byRole(view.host, "button", view.t("txn.note_save")));
  await settle();
  assert.equal(textByTestId(view.host, "txn-notes-error"), view.t("errors:database_unavailable"));
  assert.ok(field instanceof HTMLTextAreaElement && field.value === " Prenda ");
  await click(byRole(view.host, "button", view.t("txn.note_save")));
  await settle();
  assert.ok(focused() === field);
  await write(field, "");
  await click(byRole(view.host, "button", view.t("txn.note_save")));
  await settle();
  assert.deepEqual(sent, ["Prenda", "Prenda", null]);
  view.unmount();
});

void test("what is written on a note while it is saved stays", async () => {
  let answer: (line: TxnDetail) => void = () => undefined;
  const view = await open({ note: () => new Promise((resolve) => { answer = resolve; }) });
  const field = byRole(view.host, "textbox", view.t("txn.note")) as HTMLTextAreaElement;
  await write(field, "Prenda");
  await click(byRole(view.host, "button", view.t("txn.note_save")));
  await write(field, "Prenda da Ana");
  await act(async () => { answer(detail({ notes: "Prenda" })); await Promise.resolve(); });
  await settle();
  assert.equal(field.value, "Prenda da Ana");
  assert.equal(allByRole(view.host, "button", view.t("txn.note_save")).length, 1);
  view.unmount();
});

void test("the parts of a line are edited in place, and the list follows with its fees", async () => {
  await resize(1280);
  const saved: AllocationSave[] = [];
  const asked: LineQuery[] = [];
  const moved = detail({ linked: true, allocations: [part({ scopeId: "s2" })] });
  const view = await open({
    lines: (query) => {
      asked.push(query);
      const fee = row({ id: "line-9", description: "TAXA", linked: true, valueDate: "2099-04-04", allocations: [part({ scopeId: saved.length === 0 ? "s1" : "s2" })] });
      return Promise.resolve({ rows: query.linked === true ? [fee] : [row({ linked: true }), fee], next: null });
    },
    save: (_id, body) => {
      saved.push(body);
      return Promise.resolve(moved);
    },
  });
  await click(byRole(view.host, "button", view.t("txn.edit_parts")));
  await click(byRole(view.host, "button", view.t("kit.cancel")));
  await click(byRole(view.host, "button", view.t("txn.edit_parts")));
  const drawer = byRole(view.host, "region", view.t("title.transaction"));
  await write(byRole(drawer, "combobox", view.t("txn.scope")), "s2");
  await click(byRole(drawer, "button", view.t("txn.save")));
  assert.equal(saved.length, 0);
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("txn.scope_confirm")));
  await settle();
  assert.equal(saved.length, 1);
  assert.deepEqual(asked.find((query) => query.linked === true), { limit: 200, from: "2099-04-02", to: "2099-04-04", linked: true });
  assert.deepEqual(allByRole(view.host, "row").slice(1).map((line) => line.children[3]?.textContent), ["Ana", "Ana"]);
  view.unmount();
});
