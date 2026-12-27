import assert from "node:assert/strict";
import { test } from "node:test";

import { act } from "react";

import type { LedgerActions } from "../api/ledger.ts";
import { refused, type Failure } from "../api/outcome.ts";
import type { TemplatePart } from "../domain/templates.ts";
import type { SplitState } from "../domain/split.ts";
import type { AllocationSave } from "../domain/txnDraft.ts";
import { splitFrom } from "../domain/txnRead.ts";
import { createI18n } from "../i18n/index.ts";
import { CATALOG, detail, ledger, part, templates } from "../test/lines.ts";
import { renderWithLocale, textByTestId } from "../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../test/roles.ts";
import { SplitEditor } from "./SplitEditor.tsx";

const TAGS = new Map(CATALOG.tags.map((tag) => [tag.id, tag.name]));
const PHARMACY = { id: "u1", categoryId: "c2", code: "farmacia", label: { pt: "Farmácia", en: "Pharmacy" } };

const SAVED = "saved";
const CANCELLED = "cancelled";

type Sent = AllocationSave & { readonly ok: true };

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function startOf(parts = [part()]): SplitState {
  return splitFrom(detail({ allocations: parts }), TAGS);
}

async function open({ start = startOf(), fees = 0, actions = {}, answers = [] }: {
  readonly start?: SplitState;
  readonly fees?: number;
  readonly actions?: Partial<LedgerActions>;
  readonly answers?: readonly Failure[];
} = {}) {
  const sent: Sent[] = [];
  const done: string[] = [];
  const left = [...answers];
  const view = await renderWithLocale((
    <SplitEditor
      start={start}
      fees={fees}
      catalog={CATALOG}
      actions={ledger({ subcategories: (id) => Promise.resolve({ rows: id === "c2" ? [PHARMACY] : [] }), ...actions })}
      onSave={(body) => {
        sent.push(body);
        return Promise.resolve(left.shift() ?? { ok: true });
      }}
      onSaved={() => { done.push(SAVED); }}
      onCancel={() => { done.push(CANCELLED); }}
    />
  ), "pt-PT");
  await settle();
  const { t } = await createI18n("pt-PT");
  const partOf = (index: number) => {
    const found = view.host.querySelectorAll("fieldset")[index - 1];
    assert.ok(found !== undefined);
    return found;
  };
  const button = (name: string) => byRole(view.host, "button", name);
  return { ...view, t, sent, done, partOf, button, save: async () => { await click(button(t("txn.save"))); await settle(); } };
}

void test("a line is cut in two, and the second part takes what is left", async () => {
  const view = await open({ fees: 2 });
  assert.ok(view.host.textContent.includes(view.t("txn.fees_follow")));
  await write(byRole(view.partOf(1), "textbox", view.t("txn.amount")), "4,00");
  assert.equal(textByTestId(view.host, "split-left"), "Restante: -6,00\u00a0€");
  await view.save();
  assert.equal(view.sent.length, 0);
  assert.equal(descriptionOf(view.button(view.t("txn.save"))), view.t("txn.fix_left"));
  await click(view.button(view.t("txn.add_part")));
  const second = view.partOf(2);
  assert.ok(document.activeElement === byRole(second, "textbox", view.t("txn.amount")));
  await write(byRole(second, "combobox", view.t("txn.category")), "c2");
  await settle();
  await write(byRole(second, "combobox", view.t("txn.subcategory")), "u1");
  await write(byRole(second, "combobox", view.t("txn.beneficiary")), "m1");
  await write(byRole(second, "combobox", view.t("txn.tags")), "Férias & Sol");
  await write(byRole(second, "combobox", view.t("txn.tags")), "viagemteste");
  await click(byRole(second, "button", view.t("txn.tag_remove", { name: "viagemteste" })));
  await write(byRole(second, "textbox", view.t("txn.note")), "Metade");
  await view.save();
  assert.deepEqual(view.sent[0]?.allocations, [
    { scope_code: "conjunta", category_code: "varias", subcategory_code: null, beneficiary_id: null, tags: [], amount_minor: -400, note: null, source: "manual" },
    { scope_code: "conjunta", category_code: "saude", subcategory_code: "farmacia", beneficiary_id: "m1", tags: ["Férias & Sol"], amount_minor: -600, note: "Metade", source: "manual" },
  ]);
  assert.equal(view.sent[0].attestation, null);
  assert.deepEqual(view.done, [SAVED]);
  view.unmount();
});

void test("a text that is not a number is not saved as the old amount", async () => {
  const view = await open();
  const amount = byRole(view.partOf(1), "textbox", view.t("txn.amount"));
  await write(amount, "dez");
  assert.equal(descriptionOf(view.button(view.t("txn.save"))), view.t("txn.fix_numbers"));
  await view.save();
  assert.equal(view.sent.length, 0);
  await write(amount, "10");
  act(() => { amount.focus(); });
  act(() => { amount.blur(); });
  assert.ok(amount instanceof HTMLInputElement);
  assert.equal(amount.value, "-10,00\u00a0€");
  view.unmount();
});

void test("percents give the amounts once they add up to 100", async () => {
  const view = await open();
  await click(view.button(view.t("txn.add_part")));
  await click(view.button(view.t("txn.equal")));
  await click(view.button(view.t("txn.percent")));
  const share = (index: number) => byRole(view.partOf(index), "textbox", view.t("txn.share"));
  assert.ok(share(1) instanceof HTMLInputElement);
  await write(share(1), "70");
  assert.equal(textByTestId(view.host, "split-left"), "Percentagens: 120 de 100Restante: 0,00\u00a0€");
  assert.equal(descriptionOf(view.button(view.t("txn.save"))), view.t("txn.fix_percents"));
  await write(share(2), "3x");
  assert.equal(descriptionOf(share(2)), view.t("txn.percent_whole"));
  assert.equal(descriptionOf(view.button(view.t("txn.save"))), view.t("txn.fix_numbers"));
  await write(share(2), "30");
  await view.save();
  assert.deepEqual(view.sent[0]?.allocations.map((row) => row.amount_minor), [-700, -300]);
  await click(byRole(view.partOf(1), "button", view.t("txn.part_remove", { index: 1 })));
  assert.ok(document.activeElement === share(1));
  await click(view.button(view.t("txn.percent")));
  assert.equal(allByRole(view.host, "textbox", view.t("txn.share")).length, 0);
  view.unmount();
});

void test("money that moves to another scope is shown before it is saved", async () => {
  const view = await open({ answers: [refused(409, "attestation_mismatch")] });
  await write(byRole(view.partOf(1), "combobox", view.t("txn.scope")), "s2");
  await view.save();
  assert.equal(view.sent.length, 0);
  const dialog = byRole(view.host, "dialog");
  assert.ok(dialog.textContent.includes("Mudar de Conjunta para Ana? 1 movimento, -10,00\u00a0€"));
  await click(byRole(dialog, "button", view.t("txn.scope_confirm")));
  await settle();
  assert.ok(dialog.textContent.includes(view.t("errors:attestation_mismatch")));
  assert.deepEqual(view.sent[0]?.attestation, { by_scope: [{ scope_id: "s2", count: 1, total_minor: -1000 }], total_count: 1, total_minor: -1000 });
  await click(byRole(dialog, "button", view.t("txn.scope_confirm")));
  await settle();
  assert.deepEqual(view.done, [SAVED]);
  view.unmount();
  const two = await open({ start: startOf([part({ amountMinor: -400 }), part({ id: "part-2", scopeId: "s2", amountMinor: -600 })]) });
  await write(byRole(two.partOf(1), "textbox", two.t("txn.amount")), "-600");
  await write(byRole(two.partOf(1), "textbox", two.t("txn.amount")), "-5");
  await write(byRole(two.partOf(2), "textbox", two.t("txn.amount")), "-5");
  await two.save();
  const lists = allByRole(byRole(two.host, "dialog"), "list").map((list) => list.textContent);
  assert.deepEqual(lists, ["Conjunta-4,00\u00a0€Ana-6,00\u00a0€", "Conjunta-5,00\u00a0€Ana-5,00\u00a0€"]);
  await click(byRole(byRole(two.host, "dialog"), "button", two.t("kit.cancel")));
  assert.equal(allByRole(two.host, "dialog").length, 0);
  two.unmount();
});

void test("cancel asks first when something changed", async () => {
  const view = await open();
  await click(view.button(view.t("kit.cancel")));
  assert.deepEqual(view.done, [CANCELLED]);
  await write(byRole(view.partOf(1), "textbox", view.t("txn.note")), "Metade");
  await click(view.button(view.t("kit.cancel")));
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("kit.dialog.stay")));
  assert.equal(view.done.length, 1);
  await click(view.button(view.t("kit.cancel")));
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("kit.dialog.discard")));
  assert.equal(view.done.length, 2);
  view.unmount();
});

void test("a part keeps a label that is not offered, and says what stops the save", async () => {
  let calls = 0;
  const view = await open({
    start: startOf([part({ categoryId: "c2", subcategoryId: "u1", tagIds: ["gone"] })]),
    actions: {
      subcategories: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? refused(503, "database_unavailable") : { rows: [{ ...PHARMACY, active: false }] });
      },
    },
  });
  const save = () => descriptionOf(view.button(view.t("txn.save")));
  assert.equal(save(), view.t("txn.fix_wait"));
  await click(view.button(view.t("remote.retry")));
  await settle();
  assert.equal(byRole(view.partOf(1), "combobox", view.t("txn.subcategory")).textContent, "NenhumaFarmácia");
  assert.equal(save(), view.t("txn.fix_tags"));
  await write(byRole(view.partOf(1), "combobox", view.t("txn.tags")), "viagemteste");
  assert.equal(save(), "");
  await write(byRole(view.partOf(1), "combobox", view.t("txn.category")), "");
  assert.equal(save(), view.t("txn.fix_labels"));
  view.unmount();
  const refund = await open({ start: { ...startOf([part({ amountMinor: 1000 })]), total: 1000 } });
  await write(byRole(refund.partOf(1), "textbox", refund.t("txn.amount")), "-5");
  await click(refund.button(refund.t("txn.add_part")));
  assert.equal(descriptionOf(refund.button(refund.t("txn.save"))), refund.t("txn.fix_sign"));
  refund.unmount();
});

void test("a template cuts the line, and the parts can be kept as another template", async () => {
  const kept: [string, readonly TemplatePart[]][] = [];
  const labels = { scopeCode: "ana", categoryCode: "saude", subcategoryCode: "farmacia", beneficiaryId: "m1", tags: ["viagemteste"] };
  let calls = 0;
  const view = await open({
    actions: {
      templates: templates({
        list: () => Promise.resolve({ rows: [{ id: "t1", name: "Renda", parts: [] }] }),
        preview: (amountMinor, source) => {
          calls += 1;
          assert.deepEqual([amountMinor, source], [-1000, { id: "t1" }]);
          return Promise.resolve(calls === 1 ? refused(422, "fixed_exceeds") : {
            shares: [{ ...labels, amountMinor: -250 }, { ...labels, categoryCode: "varias", subcategoryCode: null, amountMinor: -750 }],
          });
        },
        save: (id, name, parts) => {
          kept.push([name, parts]);
          return Promise.resolve(kept.length === 1 ? refused(422, "invalid_body") : { id: id ?? "t2", name, parts });
        },
      }),
    },
  });
  const pick = () => byRole(view.host, "combobox", view.t("txn.template_apply"));
  await write(pick(), "t1");
  await settle();
  assert.ok(view.host.textContent.includes(view.t("errors:fixed_exceeds")));
  await write(pick(), "t1");
  await settle();
  await settle();
  assert.equal(view.host.querySelectorAll("fieldset").length, 2);
  await click(view.button(view.t("txn.template_keep")));
  const dialog = byRole(view.host, "dialog");
  await click(byRole(dialog, "button", view.t("txn.save")));
  assert.equal(kept.length, 0);
  await write(byRole(dialog, "textbox", view.t("txn.template_name")), " Consulta ");
  await click(byRole(dialog, "radio", view.t("txn.keep_fixed")));
  await click(byRole(dialog, "button", view.t("txn.save")));
  await settle();
  assert.ok(dialog.textContent.includes(view.t("errors:invalid_body")));
  await click(byRole(dialog, "radio", view.t("txn.keep_percent")));
  await click(byRole(dialog, "button", view.t("txn.save")));
  await settle();
  assert.deepEqual(kept.map(([name, parts]) => [name, parts.map((item) => [item.share, item.value, item.subcategoryCode])]), [
    ["Consulta", [["fixed", 250, "farmacia"], ["remainder", 0, null]]],
    ["Consulta", [["percent", 2500, "farmacia"], ["remainder", 0, null]]],
  ]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  await view.save();
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("txn.scope_confirm")));
  await settle();
  assert.deepEqual(view.sent[0]?.allocations.map((row) => [row.amount_minor, row.subcategory_code, row.beneficiary_id, row.source]), [
    [-250, "farmacia", "m1", "manual"], [-750, null, "m1", "manual"],
  ]);
  view.unmount();
});
