import assert from "node:assert/strict";
import { test } from "node:test";

import { act, useState } from "react";

import type { LedgerActions } from "../api/ledger.ts";
import { refused } from "../api/outcome.ts";
import type { TemplateActions } from "../api/templates.ts";
import type { SplitTemplate, TemplatePart } from "../domain/templates.ts";
import { createI18n } from "../i18n/index.ts";
import { ledger, templates } from "../test/lines.ts";
import { renderWithLocale } from "../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../test/roles.ts";
import { TemplatesScreen } from "./TemplatesScreen.tsx";

const LABELS = { scopeCode: "conjunta", categoryCode: "saude", subcategoryCode: "farmacia", beneficiaryId: null, tags: [] };
const RENT: SplitTemplate = { id: "t1", name: "Renda", parts: [{ ...LABELS, share: "percent", value: 3333 }, { ...LABELS, scopeCode: "ana", share: "remainder", value: 0 }] };

function Routed({ start, actions }: { readonly start: string; readonly actions: LedgerActions }) {
  const [path, setPath] = useState(start);
  return <TemplatesScreen path={path} actions={actions} onNavigate={setPath} />;
}

async function settle(wait = 0): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, wait));
  });
}

async function open(start: string, over: Partial<TemplateActions>, more: Partial<LedgerActions> = {}) {
  const view = await renderWithLocale(<Routed start={start} actions={ledger({ ...more, templates: templates(over) })} />, "pt-PT");
  await settle();
  const { t } = await createI18n("pt-PT");
  return { ...view, t };
}

void test("a new template is tried on an amount and saved", async () => {
  const saved: (readonly [string | null, string, readonly TemplatePart[]])[] = [];
  const tried: unknown[] = [];
  const view = await open("/templates", {
    preview: (amount, source) => {
      tried.push([amount, source]);
      return Promise.resolve({ shares: [{ ...LABELS, amountMinor: -2500 }, { ...LABELS, scopeCode: "ana", amountMinor: -7500 }] });
    },
    save: (id, name, parts) => {
      saved.push([id, name, parts]);
      return Promise.resolve(saved.length === 1 ? refused(422, "invalid_body") : { id: "t9", name, parts });
    },
  }, { subcategories: () => Promise.resolve({ rows: [{ id: "u1", categoryId: "c2", code: "farmacia", label: { pt: "Farmácia", en: "" } }] }) });
  assert.ok(view.host.textContent.includes(view.t("txn.templates_none")));
  await click(byRole(view.host, "link", view.t("txn.template_new")));
  const save = () => byRole(view.host, "button", view.t("txn.save"));
  const part = (index: number) => {
    const found = view.host.querySelectorAll("fieldset")[index - 1];
    assert.ok(found !== undefined);
    return found;
  };
  const label = async (index: number, scope: string, category: string) => {
    await write(byRole(part(index), "combobox", view.t("txn.scope")), scope);
    await write(byRole(part(index), "combobox", view.t("txn.category")), category);
  };
  assert.equal(descriptionOf(save()), view.t("txn.template_name_first"));
  await write(byRole(view.host, "textbox", view.t("txn.template_name")), "Consulta");
  assert.equal(descriptionOf(save()), view.t("txn.fix_labels"));
  await label(1, "conjunta", "saude");
  await settle();
  await write(byRole(part(1), "combobox", view.t("txn.subcategory")), "farmacia");
  await label(2, "ana", "varias");
  assert.equal(descriptionOf(save()), "");
  await write(byRole(part(1), "textbox", view.t("txn.share")), "25");
  await settle(450);
  assert.deepEqual(tried.at(-1), [-10000, { parts: [
    { ...LABELS, share: "percent", value: 2500 }, { ...LABELS, scopeCode: "ana", categoryCode: "varias", subcategoryCode: null, share: "remainder", value: 0 },
  ] }]);
  assert.equal(byRole(view.host, "list", view.t("txn.template_result")).textContent, "Conjunta · Saúde-25,00\u00a0€Ana · Saúde-75,00\u00a0€");
  await click(save());
  await settle();
  assert.ok(view.host.textContent.includes(view.t("errors:invalid_body")));
  await click(save());
  await settle();
  assert.deepEqual(saved.map(([id, name]) => [id, name]), [[null, "Consulta"], [null, "Consulta"]]);
  byRole(view.host, "link", view.t("txn.template_new"));
  view.unmount();
});

void test("an amount that the engine refuses shows no parts of the amount before it", async () => {
  const view = await open("/templates/t1", {
    list: () => Promise.resolve({ rows: [RENT] }),
    preview: (amount) => Promise.resolve(amount === -10_000 ? { shares: [{ ...LABELS, amountMinor: -5000 }, { ...LABELS, amountMinor: -5000 }] } : refused(422, "invalid_body")),
  });
  await settle(450);
  const parts = () => allByRole(view.host, "list", view.t("txn.template_result")).length;
  assert.equal(parts(), 1);
  await write(byRole(view.host, "textbox", view.t("txn.template_sample")), "-0,01");
  await settle(450);
  assert.equal(parts(), 0);
  view.unmount();
});

void test("each kind of part has its own field, and a set that does not add up says why", async () => {
  const view = await open("/templates/t1", { list: () => Promise.resolve({ rows: [RENT] }) });
  const save = () => descriptionOf(byRole(view.host, "button", view.t("txn.save")));
  const [first, second] = view.host.querySelectorAll("fieldset");
  assert.ok(first !== undefined && second !== undefined);
  const share = byRole(first, "textbox", view.t("txn.share"));
  assert.ok(share instanceof HTMLInputElement && share.value === "33,33");
  await write(share, "120");
  assert.equal(descriptionOf(share), view.t("txn.percent_wrong"));
  assert.equal(save(), view.t("txn.fix_numbers"));
  await write(share, "50");
  const kind = (field: ParentNode) => byRole(field, "combobox", view.t("txn.share_kind"));
  await write(kind(second), "percent");
  await write(byRole(second, "textbox", view.t("txn.share")), "40");
  assert.equal(save(), view.t("errors:percent_sum"));
  await write(kind(second), "ratio");
  await write(byRole(second, "textbox", view.t("txn.weight")), "0");
  assert.equal(descriptionOf(byRole(second, "textbox", view.t("txn.weight"))), view.t("txn.weight_wrong"));
  await write(byRole(second, "textbox", view.t("txn.weight")), "2");
  assert.equal(save(), view.t("errors:mixed_shares"));
  await write(kind(first), "remainder");
  await write(kind(second), "remainder");
  assert.equal(save(), view.t("errors:two_remainders"));
  await write(kind(second), "fixed");
  await write(byRole(second, "textbox", view.t("txn.amount")), "-5");
  assert.equal(save(), view.t("txn.fix_numbers"));
  await write(byRole(second, "textbox", view.t("txn.amount")), "5");
  assert.equal(save(), "");
  await write(byRole(second, "combobox", view.t("txn.category")), "varias");
  await click(byRole(view.host, "button", view.t("txn.add_part")));
  await click(byRole(view.host, "button", view.t("txn.part_remove", { index: 3 })));
  await click(byRole(view.host, "button", view.t("kit.cancel")));
  await click(byRole(byRole(view.host, "dialog"), "button", view.t("kit.dialog.discard")));
  assert.equal(byRole(view.host, "link", "Renda").getAttribute("href"), "/templates/t1");
  await click(byRole(view.host, "link", "Renda"));
  await click(byRole(view.host, "button", view.t("kit.cancel")));
  byRole(view.host, "link", "Renda");
  view.unmount();
});

void test("a template that rules use is removed only when the person turns them off", async () => {
  const asked: boolean[] = [];
  let rows = [RENT];
  const view = await open("/templates", {
    list: () => Promise.resolve({ rows }),
    remove: (_id, disable) => {
      asked.push(disable);
      rows = disable ? [] : rows;
      return Promise.resolve(disable ? null : refused(409, "referenced_by_rules", { rules: [{ name: "Regra teste" }] }));
    },
  });
  assert.ok(view.host.textContent.includes("2 partes: Conjunta · Saúde, Ana · Saúde"));
  await click(byRole(view.host, "button", view.t("txn.template_remove_name", { name: "Renda" })));
  const dialog = byRole(view.host, "dialog");
  await click(byRole(dialog, "button", view.t("txn.remove")));
  await settle();
  assert.ok(dialog.textContent.includes("Regra teste"));
  await click(byRole(dialog, "button", view.t("txn.template_remove_rules")));
  await settle();
  assert.deepEqual(asked, [false, true]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  assert.ok(view.host.textContent.includes(view.t("txn.templates_none")));
  view.unmount();
});

void test("an address without a template says so, and a list that fails can be asked again", async () => {
  let calls = 0;
  const view = await open("/templates/gone", {
    list: () => {
      calls += 1;
      return Promise.resolve(calls === 1 ? refused(503, "database_unavailable") : { rows: [RENT] });
    },
  });
  assert.ok(view.host.textContent.includes(view.t("errors:database_unavailable")));
  await click(byRole(view.host, "button", view.t("remote.retry")));
  await settle();
  assert.ok(view.host.textContent.includes(view.t("errors:not_found")));
  byRole(view.host, "link", "Renda");
  view.unmount();
  const names = await open("/templates", {}, { catalog: () => Promise.resolve(refused(503, "database_unavailable")) });
  assert.ok(names.host.textContent.includes(names.t("errors:database_unavailable")));
  names.unmount();
});
