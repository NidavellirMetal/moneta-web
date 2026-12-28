import assert from "node:assert/strict";
import { test } from "node:test";

import { act } from "react";

import { refused } from "../../api/outcome.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, routed, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, nameOf, press, resize, write } from "../../test/roles.ts";
import { benchOf, ruleRow, rulesOf, runsOf, says, settle, THREE } from "../../test/rules.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { RulesScreen } from "./RulesScreen.tsx";

type Rules = ReturnType<typeof rulesOf>;

const LIST = "/rules";

async function open(actions: Rules = rulesOf(), path = LIST, runs = runsOf()) {
  const visited: string[] = [];
  const view = await renderWithLocale(
    <ToastProvider><RulesScreen path={path} actions={actions} bench={benchOf()} runs={runs} onNavigate={(to) => { visited.push(to); }} /></ToastProvider>,
    "pt-PT",
  );
  await settle();
  const { t } = await createI18n("pt-PT");
  const order = () => allByRole(view.host, "link").map(nameOf).filter((name) => THREE.some((rule) => rule.name === name));
  const act = async (rule: string, key: "up" | "down" | "duplicate" | "archive" | "apply" | "restore") => {
    const menu = byRole(view.host, "button", t("rule.menu", { name: rule }));
    if (menu.getAttribute("aria-expanded") !== "true") {
      await click(menu);
    }
    const button = byRole(view.host, "button", t(`rule.${key}`));
    button.focus();
    await click(button);
    await settle();
  };
  return { ...view, t, visited, order, act, said: () => allByRole(view.host, "status").map((node) => node.textContent).join(" ") };
}

void test("the list says what each rule looks for and what it does", async () => {
  const view = await open(rulesOf([
    ruleRow({
      match: { all: [{ field: "merchant", op: "equals", value: "LOJA TESTE" }, { not: { field: "sign", op: "is", value: "credit" } }, { any: [{ field: "amount", op: "lt", value: 1234 }, { field: "amount", op: "between", value: [100, 250] }] }] },
      action: { type: "classify", scope_code: "conjunta", category_code: "saude", subcategory_code: "farmacia", beneficiary_id: "m1", tags: ["Férias & Sol"] },
      groupId: "g2",
      hits30: 3,
      hitsTotal: 9,
      overridden: 3,
      lint: ["conflict"],
    }),
    ruleRow({ id: "r2", name: "Farmácia", priority: 20, action: { type: "split", template_id: "m1" } }),
    ruleRow({ id: "r3", name: "Viagens", priority: 30, action: { type: "tag", tags: ["viagemteste"] } }),
  ]));
  const cells = allByRole(view.host, "row").map((row) => row.textContent);
  assert.match(cells[1] ?? "", /Comerciante igual a «LOJA TESTE» e não é verdade que é um crédito e \(montante menor que 12,34\s€ ou montante entre 1,00\s€ e 2,50\s€\)/u);
  assert.match(cells[1] ?? "", /Conjunta › Saúde › Farmácia · para Ana Modelo · etiquetas Férias & Sol/u);
  assert.match(cells[1] ?? "", /Viagens.*Grupo desligado.*Contradiz outra/u);
  assert.match(cells[1] ?? "", /3 em 30 dias, 9 no total25 % corrigidas/u);
  assert.match(cells[2] ?? "", /Dividir com o modelo Metade/u);
  assert.match(cells[3] ?? "", /Etiquetar com viagemteste/u);
  view.unmount();
});

void test("a condition that only the engine can write still reads as a sentence", async () => {
  const match = {
    all: [
      { field: "account", op: "in", value: ["acc"] },
      { field: "account_kind", op: "in", value: ["checking", "cash"] },
      { field: "original_currency", op: "is_set" },
      { field: "day_of_month", op: "between", value: [1, 5] },
      { field: "value_date", op: "gte", value: "2099-01-02" },
      { field: "txn_type", op: "in", value: ["purchase"] },
      { field: "novidade", op: "outra", value: "x" },
    ],
  };
  const view = await open(rulesOf([ruleRow({ match })]));
  const text = allByRole(view.host, "row")[1]?.textContent ?? "";
  assert.match(text, /Conta é Conta Teste e tipo de conta é conta à ordem ou dinheiro e tem outra moeda e dia do mês entre 1 e 5 e data-valor maior ou igual a 02\/01\/2099 e tipo de movimento é \S+ e novidade outra x/iu);
  view.unmount();
});

void test("a rule keeps the focus while it moves, and one request saves the order", async () => {
  const saved: unknown[] = [];
  const view = await open(rulesOf(THREE, { reorder: (version, ids) => { saved.push([version, ids]); return Promise.resolve(null); } }));
  assert.deepEqual(view.order(), ["Renda", "Farmácia", "Viagens"]);
  await view.act("Viagens", "up");
  assert.ok(document.activeElement === byRole(view.host, "button", view.t("rule.up")), "the button keeps the focus");
  await click(byRole(view.host, "button", view.t("rule.up")));
  assert.deepEqual(view.order(), ["Viagens", "Renda", "Farmácia"]);
  assert.ok(view.said().includes(view.t("rule.moved", { name: "Viagens", place: 1, count: 3 })));
  await click(byRole(view.host, "button", view.t("rule.up")));
  assert.ok(view.said().includes(view.t("rule.is_first", { name: "Viagens" })));
  assert.deepEqual(saved, [], "nothing is saved yet");
  await click(byRole(view.host, "button", view.t("rule.order_save")));
  await settle();
  assert.deepEqual(saved, [[4, ["r3", "r1", "r2"]]]);
  assert.equal(allByRole(view.host, "group", view.t("rule.order")).length, 0);
  view.unmount();
});

void test("Alt and an arrow move the rule that has the focus", async () => {
  const view = await open();
  const link = byRole(view.host, "link", "Renda");
  link.focus();
  assert.equal(await press(link, "ArrowDown"), true, "the arrow alone stays with the browser");
  assert.equal(await press(link, "ArrowDown", { altKey: true }), false);
  assert.deepEqual(view.order(), ["Farmácia", "Renda", "Viagens"]);
  assert.ok(document.activeElement === byRole(view.host, "link", "Renda"));
  await press(byRole(view.host, "link", "Renda"), "ArrowDown", { altKey: true });
  await press(byRole(view.host, "link", "Renda"), "ArrowDown", { altKey: true });
  assert.ok(view.said().includes(view.t("rule.is_last", { name: "Renda" })));
  await click(byRole(view.host, "button", view.t("rule.order_reset")));
  assert.deepEqual(view.order(), ["Renda", "Farmácia", "Viagens"]);
  view.unmount();
});

void test("an order that is not saved survives another change, and an old one starts again", async () => {
  let reads = 0;
  const actions = rulesOf(THREE, {
    list: () => { reads += 1; return Promise.resolve({ items: THREE, version: 4 + reads, complete: true }); },
    reorder: () => Promise.resolve(refused(409, "ruleset_changed")),
  });
  const view = await open(actions);
  await view.act("Renda", "down");
  await click(byRole(view.host, "switch", view.t("rule.enabled_of", { name: "Viagens" })));
  await settle();
  assert.equal(reads, 2);
  assert.deepEqual(view.order(), ["Farmácia", "Renda", "Viagens"]);
  await click(byRole(view.host, "button", view.t("rule.order_save")));
  await settle();
  assert.equal(textByTestId(view.host, "rules-write-error").includes(view.t("errors:ruleset_changed")), true);
  assert.deepEqual([reads, view.order()], [3, ["Renda", "Farmácia", "Viagens"]]);
  view.unmount();
});

void test("a list that is read after a save shows the order of the engine, and the next move starts from it", async () => {
  const [renda, farmacia, viagens] = THREE;
  assert.ok(renda !== undefined && farmacia !== undefined && viagens !== undefined);
  const placed = (rows: readonly (typeof renda)[]) => rows.map((rule, index) => ({ ...rule, priority: (index + 1) * 10 }));
  const saved: unknown[] = [];
  const lists = [THREE, placed([farmacia, renda, viagens]), placed([viagens, renda, farmacia])];
  let reads = 0;
  const view = await open(rulesOf(THREE, {
    list: () => { reads += 1; return Promise.resolve({ items: lists[reads - 1] ?? [], version: 3 + reads, complete: true }); },
    reorder: (version, ids) => { saved.push([version, ids]); return Promise.resolve(null); },
  }));
  await view.act("Renda", "down");
  await click(byRole(view.host, "button", view.t("rule.order_save")));
  await settle();
  assert.deepEqual([reads, view.order()], [2, ["Farmácia", "Renda", "Viagens"]]);
  // Somebody else gave the rules another order before this page reads them again.
  await click(byRole(view.host, "switch", view.t("rule.enabled_of", { name: "Viagens" })));
  await settle();
  assert.deepEqual([reads, view.order()], [3, ["Viagens", "Renda", "Farmácia"]]);
  assert.equal(allByRole(view.host, "group", view.t("rule.order")).length, 0);
  await press(byRole(view.host, "link", "Farmácia"), "ArrowUp", { altKey: true });
  assert.deepEqual(view.order(), ["Viagens", "Farmácia", "Renda"]);
  await click(byRole(view.host, "button", view.t("rule.order_save")));
  await settle();
  assert.deepEqual(saved, [[4, ["r2", "r1", "r3"]], [6, ["r3", "r2", "r1"]]]);
  view.unmount();
});

void test("the order does not change while a filter hides some rules", async () => {
  const view = await open(rulesOf(), "/rules?lint=conflict&group=g1&state=on&origin=manual");
  assert.equal(allByRole(view.host, "columnheader", view.t("rule.place")).length, 0);
  await press(byRole(view.host, "link", "Renda"), "ArrowDown", { altKey: true });
  assert.deepEqual(view.order(), ["Renda", "Farmácia", "Viagens"]);
  assert.ok(view.said().includes(view.t("rule.locked")));
  await click(byRole(view.host, "button", view.t("rule.menu", { name: "Renda" })));
  assert.equal(allByRole(view.host, "button", view.t("rule.up")).length, 0);
  view.unmount();
});

void test("a filtered list is not the whole order while the rules without the filter are read", async () => {
  const sent: unknown[] = [];
  let answer: (rules: { items: typeof THREE; version: number; complete: true }) => void = () => undefined;
  const [bench, runs] = [benchOf(), runsOf()];
  const actions = rulesOf(THREE, {
    list: (query) => query.lint === "" ? new Promise((resolve) => { answer = resolve; }) : Promise.resolve({ items: THREE.slice(0, 2), version: 4, complete: true }),
    reorder: (_version, ids) => { sent.push(ids); return Promise.resolve(null); },
  });
  const { ui, go } = routed("/rules?lint=conflict", (path) => <ToastProvider><RulesScreen path={path} actions={actions} bench={bench} runs={runs} onNavigate={() => undefined} /></ToastProvider>);
  const view = await renderWithLocale(ui, "pt-PT");
  await settle();
  const { t } = await createI18n("pt-PT");
  const move = () => press(byRole(view.host, "link", "Renda"), "ArrowDown", { altKey: true });
  await go(LIST);
  await settle();
  await move();
  assert.equal(allByRole(view.host, "group", t("rule.order")).length, 0);
  await act(async () => { answer({ items: THREE, version: 4, complete: true }); await Promise.resolve(); });
  await settle();
  await move();
  await click(byRole(view.host, "button", t("rule.order_save")));
  await settle();
  assert.deepEqual(sent, [["r2", "r1", "r3"]]);
  view.unmount();
});

void test("a filter goes to the address, and a list without a match can be cleared", async () => {
  const asked: unknown[] = [];
  const view = await open(rulesOf([], { list: (query) => { asked.push(query); return Promise.resolve({ items: [], version: 0, complete: true }); } }), "/rules?state=off");
  assert.deepEqual(asked, [{ q: "", groupId: "", state: "off", origin: "", lint: "" }]);
  assert.ok(textByTestId(view.host, "rules-no-result").includes(view.t("rule.no_result")));
  await write(byRole(view.host, "combobox", view.t("rule.lint")), "never_matched");
  await write(byRole(view.host, "combobox", view.t("rule.group")), "g1");
  assert.deepEqual(view.visited, ["/rules?state=off&lint=never_matched", "/rules?group=g1&state=off"]);
  view.unmount();
  const none = await open(rulesOf([]));
  assert.ok(textByTestId(none.host, "rules-empty").includes(none.t("rule.empty")));
  none.unmount();
});

void test("the switch of a rule sends one change and the page reads the rules again", async () => {
  const sent: unknown[] = [];
  const view = await open(rulesOf(THREE, { bulk: (...given) => { sent.push(given); return Promise.resolve({ updated: 1 }); } }));
  await click(byRole(view.host, "switch", view.t("rule.enabled_of", { name: "Renda" })));
  await settle();
  assert.deepEqual(sent, [["disable", ["r1"], ""]]);
  view.unmount();
});

void test("the selected rules change together, and an archive asks first", async () => {
  const sent: unknown[] = [];
  const view = await open(rulesOf(THREE, { bulk: (...given) => { sent.push(given); return Promise.resolve({ updated: given[1].length }); } }));
  for (const name of ["Renda", "Farmácia"]) {
    await click(byRole(view.host, "checkbox", view.t("rule.pick", { name })));
  }
  const bar = () => byRole(view.host, "group", view.t("rule.bulk"));
  assert.ok(bar().textContent.includes(view.t("rule.selected", { count: 2 })));
  await click(byRole(bar(), "button", view.t("rule.disable")));
  await settle();
  assert.ok(view.said().includes(view.t("rule.changed_count", { count: 2 })));
  await click(byRole(bar(), "button", view.t("rule.to_group")));
  const move = byRole(view.host, "dialog", view.t("rule.to_group"));
  await click(byRole(move, "button", view.t("rule.move")));
  assert.equal(sent.length, 1, "without a group nothing is sent");
  await write(byRole(move, "combobox", view.t("rule.group")), "g1");
  await click(byRole(move, "button", view.t("rule.move")));
  await settle();
  await click(byRole(bar(), "button", view.t("rule.archive")));
  const archive = byRole(view.host, "dialog", view.t("rule.archive_title", { count: 2, name: "Renda" }));
  assert.ok(document.activeElement === byRole(archive, "button", view.t("kit.cancel")));
  await click(byRole(archive, "button", view.t("rule.archive")));
  await settle();
  assert.deepEqual(sent, [["disable", ["r1", "r2"], ""], ["move", ["r1", "r2"], "g1"], ["archive", ["r1", "r2"], ""]]);
  assert.equal(allByRole(view.host, "group", view.t("rule.bulk")).length, 0, "the archived rules are not selected any more");
  view.unmount();
});

void test("a refused archive stays in its dialog", async () => {
  const view = await open(rulesOf(THREE, { bulk: () => Promise.resolve(refused(503, "database_unavailable")) }));
  await view.act("Renda", "archive");
  const dialog = byRole(view.host, "dialog", view.t("rule.archive_title", { count: 1, name: "Renda" }));
  await click(byRole(dialog, "button", view.t("rule.archive")));
  await settle();
  assert.ok(byRole(dialog, "alert").textContent.includes(view.t("errors:database_unavailable")));
  await click(byRole(dialog, "button", view.t("kit.cancel")));
  assert.equal(allByRole(view.host, "dialog").length, 0);
  view.unmount();
});

void test("an archived rule can only come back", async () => {
  const back: string[] = [];
  const archived = ruleRow({ archived: true, priority: null, enabled: false });
  const view = await open(rulesOf([archived], { restore: (id) => { back.push(id); return Promise.resolve(null); } }), "/rules?state=archived");
  assert.equal(allByRole(view.host, "switch").length, 0);
  assert.equal(allByRole(view.host, "checkbox").length, 0);
  await click(byRole(view.host, "button", view.t("rule.menu", { name: "Renda" })));
  assert.equal(allByRole(view.host, "button", view.t("rule.archive")).length, 0);
  await click(byRole(view.host, "button", view.t("rule.restore")));
  await settle();
  assert.deepEqual(back, ["r1"]);
  assert.ok(view.said().includes(view.t("rule.restored", { name: "Renda" })));
  view.unmount();
});

void test("a copy says where it is, and a refused one says why", async () => {
  const answers = [null, refused(409, "conflict")];
  const view = await open(rulesOf(THREE, { duplicate: () => Promise.resolve(answers.shift() ?? null) }));
  await view.act("Renda", "duplicate");
  assert.ok(view.said().includes(view.t("rule.duplicated", { name: "Renda" })));
  await view.act("Renda", "duplicate");
  assert.ok(textByTestId(view.host, "rules-write-error").includes(view.t("errors:conflict")));
  view.unmount();
});

void test("one rule runs over a period from its menu", async () => {
  const asked: unknown[] = [];
  const view = await open(rulesOf(), LIST, runsOf({ preview: (window, rule) => { asked.push([window, rule]); return Promise.resolve({ id: "p1" }); } }));
  await view.act("Farmácia", "apply");
  const dialog = byRole(view.host, "dialog", view.t("run.apply_rule", { name: "Farmácia" }));
  for (const [label, day] of [["from", "2099-01-01"], ["to", "2099-01-31"]] as const) {
    await write(byRole(dialog, "textbox", view.t(`run.${label}`)), day);
  }
  await click(byRole(dialog, "button", view.t("run.preview")));
  await settle();
  assert.deepEqual(asked, [[{ from: "2099-01-01", to: "2099-01-31", accountId: "", includeManual: false }, "r2"]]);
  assert.deepEqual(view.visited, ["/rules/runs/p1?from=2099-01-01&to=2099-01-31&manual=0"]);
  view.unmount();
});

void test("the name of the next group can be written while this one is created", async () => {
  let answer: (value: null) => void = () => undefined;
  const view = await open({ ...rulesOf(), createGroup: () => new Promise((resolve) => { answer = resolve; }) });
  await click(byRole(view.host, "button", view.t("rule.groups")));
  const name = byRole(view.host, "textbox", view.t("rule.group_new")) as HTMLInputElement;
  await write(name, "Casa");
  await click(byRole(view.host, "button", view.t("rule.group_create")));
  await write(name, "Carro");
  await act(async () => { answer(null); await Promise.resolve(); });
  await settle();
  assert.equal(name.value, "Carro");
  view.unmount();
});

void test("the groups turn on and off, and a new one needs a name", async () => {
  const sent: unknown[] = [];
  const view = await open(rulesOf(THREE, {
    setGroupEnabled: (...given) => { sent.push(given); return Promise.resolve(null); },
    createGroup: (name) => { sent.push(name); return Promise.resolve(null); },
  }));
  await click(byRole(view.host, "button", view.t("rule.groups")));
  const dialog = byRole(view.host, "dialog", view.t("rule.groups"));
  await click(byRole(dialog, "switch", view.t("rule.enabled_of", { name: "Viagens" })));
  await settle();
  await click(byRole(dialog, "button", view.t("rule.group_create")));
  assert.deepEqual(sent, [["g2", true]]);
  await write(byRole(dialog, "textbox", view.t("rule.group_new")), "  Escola ");
  await click(byRole(dialog, "button", view.t("rule.group_create")));
  await settle();
  assert.deepEqual(sent, [["g2", true], "Escola"]);
  assert.equal((byRole(dialog, "textbox", view.t("rule.group_new")) as HTMLInputElement).value, "");
  view.unmount();
});

void test("a phone gets a block for each rule, with the same menu", async () => {
  await resize(360);
  try {
    const view = await open(rulesOf([ruleRow({ match: says("RENDA", "starts_with") }), ...THREE.slice(1)]));
    assert.equal(allByRole(view.host, "table").length, 0);
    const [first] = allByRole(byRole(view.host, "list", view.t("rule.caption")), "listitem");
    assert.ok(first !== undefined);
    assert.match(first.textContent, /Quando descrição começa por «RENDA».*→ Conjunta › Várias/u);
    // A block has no column heading, so the short form "2 / 9" would say nothing.
    assert.match(first.textContent, /Várias\d+ em 30 dias, \d+ no total$/u);
    await view.act("Renda", "down");
    assert.deepEqual(view.order(), ["Farmácia", "Renda", "Viagens"]);
    view.unmount();
  } finally {
    await resize(1024);
  }
});

void test("names that cannot be read keep the page closed and can be asked again", async () => {
  let asked = 0;
  const actions = rulesOf();
  const view = await open({ ...actions, catalog: () => { asked += 1; return asked === 1 ? Promise.resolve(refused(503, "database_unavailable")) : actions.catalog(); } });
  assert.ok(textByTestId(view.host, "rules-error").includes(view.t("errors:database_unavailable")));
  await click(byRole(view.host, "button", view.t("remote.retry")));
  await settle();
  assert.deepEqual(view.order(), ["Renda", "Farmácia", "Viagens"]);
  view.unmount();
});
