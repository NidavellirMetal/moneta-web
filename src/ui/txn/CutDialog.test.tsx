import assert from "node:assert/strict";
import { test } from "node:test";

import { act } from "react";

import type { LedgerActions } from "../../api/ledger.ts";
import { OFFLINE, refused } from "../../api/outcome.ts";
import type { TemplateActions } from "../../api/templates.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { createI18n } from "../../i18n/index.ts";
import { CATALOG, detail, ledger, part, row, templates } from "../../test/lines.ts";
import { renderWithLocale } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { CutDialog } from "./CutDialog.tsx";

const CLOSED = "closed";
const LABELS = { categoryCode: "varias", subcategoryCode: null, beneficiaryId: null, tags: [] };
const ROWS = [
  row({ id: "a", description: "LOJA UM", amountMinor: -1200 }),
  row({ id: "b", description: "LOJA DOIS", amountMinor: -1200 }),
  row({ id: "c", description: "LOJA PEQUENA", amountMinor: -1 }),
  row({ id: "d", description: "LOJA CORTADA", allocations: [part(), part({ id: "part-2" })] }),
];

async function settle(): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

async function open(save: LedgerActions["save"], over: Partial<TemplateActions> = {}, rows: readonly TxnRow[] = ROWS) {
  const tried: number[] = [];
  const saved: string[] = [];
  const events: string[] = [];
  const actions = ledger({
    save: (id, body) => {
      saved.push(`${id}:${String(body.allocations.length)}:${String(body.attestation?.by_scope.length)}`);
      return save(id, body);
    },
    templates: templates({
      list: () => Promise.resolve({ rows: [{ id: "t1", name: "Meio", parts: [] }] }),
      preview: (amount) => {
        tried.push(amount);
        return Promise.resolve(amount === -1 ? refused(422, "invalid_split") : {
          shares: [{ ...LABELS, scopeCode: "conjunta", amountMinor: amount / 2 }, { ...LABELS, scopeCode: "ana", amountMinor: amount / 2 }],
        });
      },
      ...over,
    }),
  });
  const view = await renderWithLocale(
    <ToastProvider>
      <CutDialog
        rows={rows}
        catalog={CATALOG}
        actions={actions}
        onClose={() => { events.push(CLOSED); }}
        onSaved={(lines) => { events.push(lines.map((line) => line.id).join(",")); }}
      />
    </ToastProvider>,
    "pt-PT",
  );
  await settle();
  const i18n = await createI18n("pt-PT");
  return { ...view, tried, saved, events, t: i18n.t.bind(i18n) };
}

void test("each line shows its parts, and one request after the other cuts them", async () => {
  const view = await open((id) => Promise.resolve(detail({ id })));
  const blocked = byRole(view.host, "button", view.t("txn.cut_save", { count: 0 }));
  assert.equal(descriptionOf(blocked), view.t("txn.cut_first"));
  assert.ok(view.host.textContent.includes(view.t("txn.cut_text")));
  await write(byRole(view.host, "combobox", view.t("txn.template")), "t1");
  await settle();
  assert.deepEqual(view.tried, [-1200, -1]);
  const items = allByRole(view.host, "listitem").map((item) => item.textContent);
  assert.equal(items[0], "LOJA UMConjunta -6,00\u00a0€ · Ana -6,00\u00a0€-12,00\u00a0€");
  assert.ok(items[2]?.includes(view.t("txn.cut_unfit")));
  assert.equal(items.length, 3);
  assert.ok(view.host.textContent.includes(view.t("txn.left_split", { count: 1 })));
  await click(byRole(view.host, "button", view.t("txn.cut_save", { count: 2 })));
  await settle();
  assert.deepEqual(view.saved, ["a:2:2", "b:2:2"]);
  assert.deepEqual(view.events, ["a,b", "closed"]);
  view.unmount();
});

void test("a line with a tag that is not known is named and left out", async () => {
  const tagged = row({ id: "e", description: "LOJA ANTIGA", amountMinor: -1200, allocations: [part({ tagIds: ["gone"] })] });
  const view = await open((id) => Promise.resolve(detail({ id })), {}, [...ROWS.slice(0, 1), tagged]);
  await write(byRole(view.host, "combobox", view.t("txn.template")), "t1");
  await settle();
  assert.ok(allByRole(view.host, "listitem")[1]?.textContent.startsWith(`LOJA ANTIGA${view.t("txn.cut_tag")}`));
  await click(byRole(view.host, "button", view.t("txn.cut_save", { count: 1 })));
  await settle();
  assert.deepEqual(view.saved, ["a:2:2"]);
  view.unmount();
});

void test("a line that fails stays in the list, and only that one is sent again", async () => {
  let refuse = true;
  const view = await open((id) => Promise.resolve(id === "a" && refuse ? refused(409, "attestation_mismatch") : detail({ id })));
  await write(byRole(view.host, "combobox", view.t("txn.template")), "t1");
  await settle();
  await click(byRole(view.host, "button", view.t("txn.cut_save", { count: 2 })));
  await settle();
  assert.deepEqual(view.events, ["b"]);
  assert.ok(view.host.textContent.includes(view.t("txn.cut_failed", { count: 1 })));
  assert.ok(allByRole(view.host, "listitem")[0]?.textContent.includes(view.t("txn.cut_not_done")));
  refuse = false;
  await click(byRole(view.host, "button", view.t("txn.cut_save", { count: 1 })));
  await settle();
  assert.deepEqual(view.saved, ["a:2:2", "b:2:2", "a:2:2"]);
  assert.deepEqual(view.events, ["b", "a", "closed"]);
  view.unmount();
});

void test("without a connection the rest is not sent, and nothing is lost", async () => {
  const view = await open(() => Promise.resolve(OFFLINE));
  await write(byRole(view.host, "combobox", view.t("txn.template")), "t1");
  await settle();
  await click(byRole(view.host, "button", view.t("txn.cut_save", { count: 2 })));
  await settle();
  assert.deepEqual(view.saved, ["a:2:2"]);
  assert.ok(view.host.textContent.includes(view.t("txn.cut_failed", { count: 2 })));
  assert.equal(view.events.length, 0);
  view.unmount();
});

void test("more than fifty lines are too many, and a page without templates says so", async () => {
  const many = Array.from({ length: 51 }, (_, index) => row({ id: `line-${String(index)}` }));
  const full = await open(() => Promise.resolve(detail()), {}, many);
  assert.ok(full.host.textContent.includes(full.t("txn.cut_most", { most: 50 })));
  assert.equal(allByRole(full.host, "combobox").length, 0);
  full.unmount();
  const none = await open(() => Promise.resolve(detail()), { list: () => Promise.resolve({ rows: [] }) });
  assert.ok(none.host.textContent.includes(none.t("txn.templates_none")));
  none.unmount();
  const offline = await open(() => Promise.resolve(detail()), { preview: () => Promise.resolve(OFFLINE) });
  await write(byRole(offline.host, "combobox", offline.t("txn.template")), "t1");
  await settle();
  assert.equal(allByRole(offline.host, "alert").filter((item) => item.textContent !== "").length, 1);
  offline.unmount();
});
