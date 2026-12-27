import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { act, useState } from "react";

import type { LedgerActions } from "../../api/ledger.ts";
import type { BulkBody } from "../../api/nextContract.ts";
import { refused } from "../../api/outcome.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { createI18n } from "../../i18n/index.ts";
import { detail, ledger, ME, part, row } from "../../test/lines.ts";
import { renderWithLocale } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, resize, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { TxnScreen } from "./TxnScreen.tsx";

const ROWS = [
  row({ id: "a", description: "LOJA UM", amountMinor: -1200 }),
  row({ id: "b", description: "LOJA DOIS", amountMinor: -300, allocations: [part({ scopeId: "s2" })] }),
  row({ id: "c", description: "LOJA CORTADA", allocations: [part({ amountMinor: -400 }), part({ id: "part-2", amountMinor: -600 })] }),
];
const BOTH = { subcategories: () => Promise.resolve({ rows: [{ id: "u1", categoryId: "c2", code: "farmacia", label: { pt: "Farmácia", en: "Pharmacy" }, active: true }] }) };

function Routed({ actions, start }: { readonly actions: LedgerActions; readonly start: string }) {
  const [path, setPath] = useState(start);
  return <ToastProvider><TxnScreen path={path} actions={actions} me={ME} onNavigate={setPath} /></ToastProvider>;
}

async function settle(): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

async function open(over: Partial<LedgerActions> = {}, rows: readonly TxnRow[] = ROWS, start = "/transactions") {
  const sent: BulkBody[] = [];
  const actions = ledger({
    lines: () => Promise.resolve({ rows, next: null, totals: { count: rows.length, totalMinor: -2500 } }),
    bulk: (body) => {
      sent.push(body);
      return Promise.resolve({ updated: true });
    },
    ...BOTH,
    ...over,
  });
  const view = await renderWithLocale(<Routed actions={actions} start={start} />, "pt-PT");
  await settle();
  const i18n = await createI18n("pt-PT");
  const t = i18n.t.bind(i18n);
  const tick = (line: string, amount: string) => click(byRole(view.host, "checkbox", t("txn.select_line", { line, amount: `${amount}\u00a0€` })));
  return { ...view, sent, t, tick };
}

afterEach(async () => { await resize(1024); });

void test("a scope cell opens a dialog that says what moves, and sends the attestation", async () => {
  const view = await open();
  const cell = byRole(view.host, "button", "Âmbito: Conjunta, LOJA UM");
  await click(cell);
  const dialog = byRole(view.host, "dialog", view.t("txn.change_scope"));
  const save = byRole(dialog, "button", view.t("txn.change_lines", { count: 0 }));
  assert.equal(descriptionOf(save), view.t("txn.nothing_changes"));
  await write(byRole(dialog, "combobox", view.t("txn.scope")), "s2");
  const effect = allByRole(dialog, "status").map((item) => item.textContent).join("");
  assert.ok(effect.includes("Mudar de Conjunta para Ana? 1 movimento, -12,00\u00a0€"));
  await click(byRole(dialog, "button", view.t("txn.change_lines", { count: 1 })));
  await settle();
  assert.deepEqual(view.sent, [{
    ids: ["a"],
    scope_code: "ana",
    attestation: { by_scope: [{ scope_id: "s2", count: 1, total_minor: -1200 }], total_count: 1, total_minor: -1200 },
  }]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  byRole(view.host, "button", "Âmbito: Ana, LOJA UM");
  view.unmount();
});

void test("the ticked lines get one category, and a split line stays out", async () => {
  const view = await open();
  await click(byRole(view.host, "checkbox", view.t("kit.rows.all")));
  const bar = byRole(view.host, "group", view.t("txn.bulk"));
  assert.ok(bar.textContent.includes(view.t("txn.selected", { count: 3 })));
  await click(byRole(bar, "button", view.t("txn.category")));
  const dialog = byRole(view.host, "dialog", view.t("txn.change_category"));
  assert.equal(descriptionOf(byRole(dialog, "button", view.t("txn.change_lines", { count: 2 }))), view.t("txn.label_first"));
  await write(byRole(dialog, "combobox", view.t("txn.category")), "c2");
  await settle();
  await write(byRole(dialog, "combobox", view.t("txn.subcategory")), "u1");
  assert.ok(dialog.textContent.includes(view.t("txn.left_split", { count: 1 })));
  await click(byRole(dialog, "button", view.t("txn.change_lines", { count: 2 })));
  await settle();
  assert.deepEqual(view.sent, [{ ids: ["a", "b"], category_code: "saude", subcategory_code: "farmacia" }]);
  byRole(view.host, "button", "Categoria: Saúde, LOJA DOIS");
  await click(byRole(view.host, "button", view.t("txn.clear_selection")));
  assert.equal(allByRole(view.host, "group").some((group) => group.dataset.testid === "txn-bulk"), false);
  view.unmount();
});

void test("tags are added, or replace the ones that are there with a warning", async () => {
  const view = await open();
  await view.tick("LOJA UM", "-12,00");
  await click(byRole(byRole(view.host, "group", view.t("txn.bulk")), "button", view.t("txn.tags")));
  const dialog = byRole(view.host, "dialog", view.t("txn.change_tags"));
  await write(byRole(dialog, "combobox", view.t("txn.tags")), "viagemteste");
  assert.equal(dialog.textContent.includes(view.t("txn.tags_lost")), false);
  await click(byRole(dialog, "button", view.t("txn.tags_replace")));
  assert.ok(dialog.textContent.includes(view.t("txn.tags_lost")));
  await click(byRole(dialog, "button", view.t("txn.tags_add")));
  await click(byRole(dialog, "button", view.t("txn.change_lines", { count: 1 })));
  await settle();
  assert.deepEqual(view.sent, [{ ids: ["a"], add_tags: ["viagemteste"] }]);
  view.unmount();
});

void test("a refused change keeps the dialog, what was chosen, and the ticks", async () => {
  const view = await open({ bulk: () => Promise.resolve(refused(409, "attestation_mismatch")) });
  await view.tick("LOJA UM", "-12,00");
  await click(byRole(byRole(view.host, "group", view.t("txn.bulk")), "button", view.t("txn.scope")));
  const dialog = byRole(view.host, "dialog", view.t("txn.change_scope"));
  await write(byRole(dialog, "combobox", view.t("txn.scope")), "s2");
  await click(byRole(dialog, "button", view.t("txn.change_lines", { count: 1 })));
  await settle();
  assert.equal(allByRole(dialog, "alert").filter((item) => item.textContent !== "").length, 1);
  byRole(view.host, "button", "Âmbito: Conjunta, LOJA UM");
  assert.ok(byRole(view.host, "group", view.t("txn.bulk")).textContent.includes(view.t("txn.selected", { count: 1 })));
  view.unmount();
});

void test("other filters start without ticks", async () => {
  const view = await open();
  await view.tick("LOJA UM", "-12,00");
  await write(byRole(view.host, "combobox", view.t("txn.scope")), "s2");
  await settle();
  assert.equal(allByRole(view.host, "group").some((group) => group.dataset.testid === "txn-bulk"), false);
  view.unmount();
});

void test("the open line is read again after a change in the list", async () => {
  let reads = 0;
  await resize(1280);
  const view = await open({
    detail: () => {
      reads += 1;
      return Promise.resolve(detail({ id: "a", description: "LOJA UM" }));
    },
  }, ROWS, "/transactions/a");
  assert.equal(reads, 1);
  await click(byRole(view.host, "button", "Âmbito: Conjunta, LOJA UM"));
  const dialog = byRole(view.host, "dialog", view.t("txn.change_scope"));
  await write(byRole(dialog, "combobox", view.t("txn.scope")), "s2");
  await click(byRole(dialog, "button", view.t("txn.change_lines", { count: 1 })));
  await settle();
  assert.equal(reads, 2);
  view.unmount();
});

void test("on a phone the lines become boxes, and the changes wait in a dialog", async () => {
  await resize(320);
  const view = await open();
  assert.equal(allByRole(view.host, "checkbox").length, 0);
  await click(byRole(view.host, "button", view.t("txn.select")));
  const bar = byRole(view.host, "group", view.t("txn.bulk"));
  assert.equal(descriptionOf(byRole(bar, "button", view.t("txn.change"))), view.t("txn.select_first"));
  await view.tick("LOJA DOIS", "-3,00");
  await click(byRole(bar, "button", view.t("txn.change")));
  await click(byRole(byRole(view.host, "dialog", view.t("txn.selected", { count: 1 })), "button", view.t("txn.category")));
  byRole(view.host, "dialog", view.t("txn.change_category"));
  await click(byRole(byRole(view.host, "dialog", view.t("txn.change_category")), "button", view.t("kit.cancel")));
  await click(byRole(view.host, "button", view.t("txn.select_stop")));
  assert.equal(allByRole(view.host, "checkbox").length, 0);
  view.unmount();
});
