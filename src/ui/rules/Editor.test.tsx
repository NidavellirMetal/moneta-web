import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";

import { act, useState } from "react";

import { refused } from "../../api/outcome.ts";
import type { EditorActions, RuleSave } from "../../api/ruleEditor.ts";
import { holdProposal } from "../../domain/workbench.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { editorOf, REPORT, says, settle } from "../../test/rules.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { Editor } from "./Editor.tsx";

const STORED = {
  id: "r1",
  name: "Farmácia",
  description: "Nota antiga",
  group_id: "g1",
  priority: 20,
  version: 3,
  enabled: true,
  match: says("FARMACIA"),
  action: { type: "classify", scope_code: "conjunta", category_code: "saude", subcategory_code: "farmacia", beneficiary_id: "m1", tags: ["Férias & Sol"] },
};

function stored(over: object = {}, more: Partial<EditorActions> = {}): EditorActions {
  return editorOf({ loadRule: () => Promise.resolve({ rule: { ...STORED, ...over } }), ...more });
}

async function open(actions: EditorActions, path = "/rules/r1") {
  const visited: string[] = [];
  const view = await renderWithLocale(<ToastProvider><Editor path={path} actions={actions} onNavigate={(to) => { visited.push(to); }} /></ToastProvider>, "pt-PT");
  await settle();
  const { t } = await createI18n("pt-PT");
  const leaves = () => [...allByRole(view.host, "group", t("rule.condition")), ...allByRole(view.host, "group", t("rule.condition_not"))];
  const push = async (name: string, host: ParentNode = view.host) => {
    await click(byRole(host, "button", name));
    await settle();
  };
  const valueOf = (leaf: ParentNode) => byRole(leaf, "textbox", t("rule.value"));
  return { ...view, t, visited, leaves, push, valueOf, summary: () => textByTestId(view.host, "editor-summary") };
}

/** Let the pause of the test pane end. */
async function pause(): Promise<void> {
  await act(async () => {
    mock.timers.tick(400);
    await Promise.resolve();
  });
  await settle();
}

function timers(t: TestContext): void {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { mock.timers.reset(); });
}

void test("a rule that is only renamed keeps every label, and an empty description goes", async () => {
  const saved: RuleSave[] = [];
  const view = await open(stored({}, { saveRule: (body) => { saved.push(body); return Promise.resolve({ id: "r1", version: 4 }); } }));
  assert.equal(view.summary(), "Quando descrição contém «FARMACIA» → Conjunta › Saúde › Farmácia · para Ana Modelo · etiquetas Férias & Sol");
  await write(byRole(view.host, "textbox", view.t("rule.name")), " Farmácia nova ");
  await write(byRole(view.host, "textbox", view.t("rule.description")), "");
  await write(byRole(view.host, "textbox", view.t("rule.note")), "Outro nome");
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, [{
    name: "Farmácia nova", description: "", groupId: "g1", enabled: true, note: "Outro nome", ruleId: "r1", suggestionId: null, version: 3,
    match: STORED.match, action: STORED.action,
  }]);
  assert.ok(allByRole(view.host, "status").some((node) => node.textContent.includes(view.t("rule.saved"))));
  assert.equal((byRole(view.host, "textbox", view.t("rule.note")) as HTMLInputElement).value, "", "the note belongs to one change");
  view.unmount();
});

void test("what is typed while the save runs stays, and the next save has it", async () => {
  const saved: RuleSave[] = [];
  const waiting: ((rule: { id: string; version: number }) => void)[] = [];
  const view = await open(stored({}, { saveRule: (body) => { saved.push(body); return new Promise((resolve) => { waiting.push(resolve); }); } }));
  const name = byRole(view.host, "textbox", view.t("rule.name")) as HTMLInputElement;
  const note = byRole(view.host, "textbox", view.t("rule.note")) as HTMLInputElement;
  const answer = async (version: number) => {
    await act(async () => { waiting.shift()?.({ id: "r1", version }); await Promise.resolve(); });
    await settle();
  };
  await write(note, "Primeira");
  await view.push(view.t("rule.save"));
  await write(name, "Farmácia da rua");
  await write(note, "Segunda");
  await answer(4);
  assert.deepEqual([name.value, note.value], ["Farmácia da rua", "Segunda"]);
  await view.push(view.t("rule.save"));
  await write(name, "Farmácia da praça");
  await answer(5);
  assert.deepEqual([name.value, note.value], ["Farmácia da praça", ""], "the note that was sent goes");
  assert.deepEqual(saved.map((body) => [body.name, body.note, body.version]), [["Farmácia", "Primeira", 3], ["Farmácia da rua", "Segunda", 4]]);
  view.unmount();
});

/** The editor behind an address that follows it, as in the app. */
function Routed({ actions, seen }: { readonly actions: EditorActions; readonly seen: (go: (path: string) => void) => void }) {
  const [path, setPath] = useState("/rules/new");
  seen(setPath);
  return <ToastProvider><Editor path={path} actions={actions} onNavigate={setPath} /></ToastProvider>;
}

void test("a new rule keeps what is typed while it is created, and is the stored rule from then on", async () => {
  const { t } = await createI18n("pt-PT");
  const sent: { readonly name: string; readonly ruleId: string | null; readonly version: number | null }[] = [];
  const tested: unknown[] = [];
  let answer: (rule: { id: string; version: number; priority: number }) => void = () => undefined;
  let go: (path: string) => void = () => undefined;
  const actions = stored({ id: "r9", name: "Guardada" }, {
    createRule: ({ name, ruleId, version }) => { sent.push({ name, ruleId, version }); return new Promise((resolve) => { answer = resolve; }); },
    saveRule: ({ name, ruleId, version }) => { sent.push({ name, ruleId, version }); return Promise.resolve(refused(409, "rule_version_conflict", { rule: { ...STORED, id: "r9", version: 2 } })); },
    testRule: (body) => { tested.push(body.priority); return Promise.resolve(REPORT); },
  });
  const view = await renderWithLocale(<Routed actions={actions} seen={(next) => { go = next; }} />, "pt-PT");
  await settle();
  const name = () => byRole(view.host, "textbox", t("rule.name")) as HTMLInputElement;
  const push = async (label: string) => { await click(byRole(view.host, "button", label)); await settle(); };
  const [leaf] = allByRole(view.host, "group", t("rule.condition"));
  assert.ok(leaf !== undefined);
  await write(byRole(leaf, "textbox", t("rule.value")), "LOJA");
  await write(byRole(view.host, "combobox", t("txn.category")), "varias");
  await write(name(), "Loja");
  await push(t("rule.save"));
  const field = name();
  await write(field, "Loja da rua");
  await act(async () => { answer({ id: "r9", version: 1, priority: 40 }); await Promise.resolve(); });
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 450); }); });
  assert.ok(name() === field);
  assert.equal(field.value, "Loja da rua");
  assert.equal(tested.at(-1), 39);
  assert.equal(view.host.querySelector("[data-testid='editor-history']")?.getAttribute("href"), "/rules/r9/history");
  await push(t("rule.save"));
  assert.deepEqual(sent, [{ name: "Loja", ruleId: null, version: null }, { name: "Loja da rua", ruleId: "r9", version: 1 }]);
  await push(t("rule.discard"));
  assert.equal(name().value, "Guardada");
  act(() => { go("/rules/new"); });
  await settle();
  assert.equal(name().value, "");
  act(() => { go("/rules/r9"); });
  await settle();
  assert.equal(name().value, "Guardada");
  view.unmount();
});

void test("a new rule says what is still missing, one thing at a time", async () => {
  const saved: RuleSave[] = [];
  const view = await open(editorOf({ createRule: (body) => { saved.push(body); return Promise.resolve({ id: "r9", version: 1 }); } }), "/rules/new");
  const save = () => byRole(view.host, "button", view.t("rule.save"));
  assert.ok(descriptionOf(save()).includes(view.t("rule.need_condition")));
  const [leaf] = view.leaves();
  assert.ok(leaf !== undefined);
  await write(view.valueOf(leaf), "LOJA");
  assert.ok(descriptionOf(save()).includes(view.t("rule.need_action")));
  await write(byRole(view.host, "combobox", view.t("txn.category")), "varias");
  assert.ok(descriptionOf(save()).includes(view.t("rule.need_name")));
  await click(save());
  assert.equal(saved.length, 0);
  await write(byRole(view.host, "textbox", view.t("rule.name")), "Loja");
  await write(byRole(view.host, "combobox", view.t("rule.group")), "g2");
  await click(byRole(view.host, "checkbox", view.t("rule.enabled")));
  await click(save());
  await settle();
  assert.deepEqual(saved.map(({ name, groupId, enabled, match, action, ruleId }) => ({ name, groupId, enabled, match, action, ruleId })), [
    { name: "Loja", groupId: "g2", enabled: false, match: says("LOJA"), action: { type: "classify", category_code: "varias", tags: [] }, ruleId: null },
  ]);
  assert.deepEqual(view.visited, ["/rules/r9"]);
  view.unmount();
});

void test("a rule of a suggestion is saved with the suggestion", async () => {
  const saved: unknown[] = [];
  holdProposal({ match: says("CAFE"), action: { type: "tag", tags: ["viagemteste"] }, suggestion_id: "s1" });
  const view = await open(editorOf({ createRule: (body) => { saved.push(body.suggestionId); return Promise.resolve({ id: "r9", version: 1 }); } }), "/rules/new");
  await write(byRole(view.host, "textbox", view.t("rule.name")), "Café");
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, ["s1"]);
  view.unmount();
});

void test("an edit changes only its own condition in a rule with groups", async () => {
  const text = (value: string) => ({ field: "description", op: "contains", value });
  const saved: unknown[] = [];
  const view = await open(stored(
    { match: { all: [{ any: [text("LOJA"), text("CAFE")] }, { not: { all: [text("RENDA")] } }] } },
    { saveRule: (body) => { saved.push(body.match); return Promise.resolve({ id: "r1", version: 4 }); } },
  ));
  assert.match(view.summary(), /\(descrição contém «LOJA» ou descrição contém «CAFE»\) e não é verdade que descrição contém «RENDA»/u);
  const [first, second] = view.leaves();
  assert.ok(first !== undefined && second !== undefined);
  await write(view.valueOf(second), "CAFE MODELO");
  await view.push(view.t("rule.remove"), first);
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, [{ all: [{ any: [text("CAFE MODELO")] }, { not: { all: [text("RENDA")] } }] }]);
  view.unmount();
});

void test("the first press adds a condition, and it can be turned around and nested", async () => {
  const view = await open(stored());
  await view.push(view.t("rule.add"));
  assert.equal(view.leaves().length, 2);
  const added = view.leaves()[1];
  assert.ok(added !== undefined);
  await write(view.valueOf(added), "LOJA");
  await view.push(view.t("rule.negate"), added);
  assert.match(view.summary(), /«FARMACIA» e não é verdade que descrição contém «LOJA»/u);
  const negated = byRole(view.host, "group", view.t("rule.condition_not"));
  assert.equal(byRole(negated, "button", view.t("rule.negate")).getAttribute("aria-pressed"), "true");
  await view.push(view.t("rule.negate"), negated);
  const back = view.leaves()[1];
  assert.ok(back !== undefined);
  await view.push(view.t("rule.nest"), back);
  const [whole] = allByRole(view.host, "button", view.t("rule.one"));
  assert.ok(whole !== undefined);
  await click(whole);
  assert.match(view.summary(), /«FARMACIA» ou descrição contém «LOJA»/u);
  view.unmount();
});

void test("an amount is written in euros and kept in cents", async () => {
  const saved: unknown[] = [];
  const view = await open(stored({}, { saveRule: (body) => { saved.push(body.match); return Promise.resolve({ id: "r1", version: 4 }); } }));
  const leaf = () => {
    const [first] = view.leaves();
    assert.ok(first !== undefined);
    return first;
  };
  await write(byRole(leaf(), "combobox", view.t("rule.field")), "amount");
  await write(byRole(leaf(), "combobox", view.t("rule.op")), "gte");
  await write(view.valueOf(leaf()), "-1 234,56");
  await view.push(view.t("rule.save"));
  await write(byRole(leaf(), "combobox", view.t("rule.op")), "between");
  await write(byRole(leaf(), "textbox", view.t("rule.low")), "20");
  const high = () => byRole(leaf(), "textbox", view.t("rule.high"));
  await write(high(), "10");
  assert.ok(descriptionOf(high()).includes(view.t("rule.backwards")));
  await view.push(view.t("rule.save"));
  assert.equal(saved.length, 1);
  await write(high(), "20,5");
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, [
    { all: [{ field: "amount", op: "gte", value: 123456 }] },
    { all: [{ field: "amount", op: "between", value: [2000, 2050] }] },
  ]);
  await write(byRole(leaf(), "combobox", view.t("rule.field")), "sign");
  await write(byRole(leaf(), "combobox", view.t("rule.value")), "credit");
  assert.match(view.summary(), /^Quando é um crédito/u);
  view.unmount();
});

void test("the engine says whether it can read an expression", async () => {
  const answers = [{ issues: ["/match/all/0/value"] }, null, refused(503, "database_unavailable")];
  const view = await open(stored({ match: says("(", "regex") }, { validateRule: () => Promise.resolve(answers.shift() ?? null) }));
  const field = () => {
    const [leaf] = view.leaves();
    assert.ok(leaf !== undefined);
    return view.valueOf(leaf);
  };
  const leave = async () => {
    await act(async () => {
      field().dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
      await Promise.resolve();
    });
    await settle();
  };
  await leave();
  assert.ok(descriptionOf(field()).includes(view.t("rule.bad_regex")));
  await write(field(), "^LOJA");
  assert.ok(!descriptionOf(field()).includes(view.t("rule.bad_regex")), "a new text is not refused yet");
  await leave();
  await leave();
  assert.ok(textByTestId(view.host, "editor-check-error").includes(view.t("errors:database_unavailable")));
  view.unmount();
});

void test("a condition that the editor cannot show stays, and the rest can change", async () => {
  const match = { all: [{ field: "account", op: "in", value: ["acc"] }] };
  const saved: unknown[] = [];
  const view = await open(stored({ match }, { saveRule: (body) => { saved.push([body.name, body.match]); return Promise.resolve({ id: "r1", version: 4 }); } }));
  assert.equal(textByTestId(view.host, "editor-locked"), view.t("rule.locked_tree"));
  assert.match(view.summary(), /^Quando conta é Conta Teste/u);
  await write(byRole(view.host, "textbox", view.t("rule.name")), "Conta");
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, [["Conta", match]]);
  view.unmount();
});

void test("another action asks for what it needs", async () => {
  const saved: unknown[] = [];
  const view = await open(stored({}, { saveRule: (body) => { saved.push(body.action); return Promise.resolve({ id: "r1", version: 4 }); } }));
  await view.push(view.t("rule.split"));
  assert.ok(descriptionOf(byRole(view.host, "button", view.t("rule.save"))).includes(view.t("rule.need_action")));
  await write(byRole(view.host, "combobox", view.t("rule.template")), "m1");
  assert.match(view.summary(), /Dividir com o modelo Metade$/u);
  await view.push(view.t("rule.save"));
  await view.push(view.t("rule.classify"));
  await write(byRole(view.host, "combobox", view.t("txn.category")), "saude");
  await settle();
  await write(byRole(view.host, "combobox", view.t("txn.subcategory")), "farmacia");
  await write(byRole(view.host, "combobox", view.t("txn.scope")), "ana");
  await write(byRole(view.host, "combobox", view.t("txn.beneficiary")), "m1");
  await view.push(view.t("rule.save"));
  assert.deepEqual(saved, [
    { type: "split", template_id: "m1" },
    { type: "classify", category_code: "saude", scope_code: "ana", subcategory_code: "farmacia", beneficiary_id: "m1", tags: [] },
  ]);
  view.unmount();
});

void test("a rule that changed meanwhile can be replaced or read again", async () => {
  const saved: unknown[] = [];
  let reads = 0;
  const view = await open(stored({}, {
    loadRule: () => { reads += 1; return Promise.resolve({ rule: { ...STORED, version: 2 + reads } }); },
    saveRule: (body) => {
      saved.push(body.version);
      return Promise.resolve(saved.length < 3 ? refused(409, "rule_version_conflict", { rule: { ...STORED, version: 9 } }) : { id: "r1", version: 10 });
    },
  }));
  await view.push(view.t("rule.save"));
  assert.ok(textByTestId(view.host, "editor-conflict").includes(view.t("rule.changed")));
  assert.equal(textByTestId(view.host, "editor-error"), "");
  await view.push(view.t("rule.discard"));
  assert.equal(reads, 2);
  await view.push(view.t("rule.save"));
  await view.push(view.t("rule.replace"));
  assert.deepEqual(saved, [3, 4, 9]);
  assert.equal(textByTestId(view.host, "editor-conflict"), "");
  view.unmount();
});

void test("a refused rule or a broken one does not open an empty form", async () => {
  const gone = await open(editorOf());
  assert.ok(textByTestId(gone.host, "editor-error").includes(gone.t("errors:not_found")));
  assert.equal(allByRole(gone.host, "textbox").length, 0);
  gone.unmount();
  const broken = await open(stored({ version: "3" }));
  assert.ok(textByTestId(broken.host, "editor-error").includes(broken.t("errors:invalid_body")));
  broken.unmount();
  const names = await open(stored({}, { catalog: () => Promise.resolve(refused(503, "database_unavailable")) }));
  assert.ok(textByTestId(names.host, "editor-error").includes(names.t("errors:database_unavailable")));
  names.unmount();
});

void test("a stored rule is tested right before itself, and a new one after the others", async (context) => {
  timers(context);
  const sent: Record<string, unknown>[] = [];
  const testRule: EditorActions["testRule"] = (body) => { sent.push({ ...body }); return Promise.resolve(REPORT); };
  const view = await open(stored({}, { testRule }));
  await pause();
  assert.deepEqual([sent[0]?.priority, sent[0]?.period, sent[0]?.limit], [19, "12m", 20]);
  await view.push(view.t("rule.period_all"));
  await pause();
  assert.equal(sent[1]?.period, "all");
  view.unmount();
  holdProposal({ match: says("CAFE"), action: { type: "tag", tags: ["viagemteste"] } });
  const fresh = await open(editorOf({ testRule }), "/rules/new");
  await pause();
  assert.equal("priority" in (sent[2] ?? {}), false);
  fresh.unmount();
});

void test("the test says how many lines change, and why some of them do not", async (context) => {
  timers(context);
  const line = { description: "LOJA TESTE", amountMinor: -1000, manual: false, linked: false, shadowedBy: null };
  const answers = [refused(503, "database_unavailable"), {
    ...REPORT,
    truncated: true,
    sample: [{ ...line, id: "s1", shadowedBy: "Renda" }, { ...line, id: "s2", manual: true, linked: true }],
  }];
  const view = await open(stored({}, { testRule: () => Promise.resolve(answers.shift() ?? REPORT) }));
  await pause();
  assert.ok(textByTestId(view.host, "editor-test-error").includes(view.t("errors:database_unavailable")));
  assert.ok(!textByTestId(view.host, "editor-trial").includes(view.t("rule.trial_running")), "a test that failed is over");
  await view.push(view.t("remote.retry"));
  assert.match(textByTestId(view.host, "editor-report"), /Movimentos que correspondem3Mudariam2Linhas por rever1/u);
  assert.ok(view.host.textContent.includes(view.t("rule.truncated")));
  const pane = textByTestId(view.host, "editor-trial");
  assert.match(pane, /Decide antes: Renda.*Escolhido à mão, não muda.*Ligado a outro, não muda/u);
  const [first] = allByRole(view.host, "link", "LOJA TESTE");
  assert.ok(first !== undefined);
  await click(first);
  assert.deepEqual(view.visited, ["/transactions/s1"]);
  view.unmount();
});

void test("one made-up line says whether the rule decides it", async () => {
  const sent: unknown[] = [];
  const tried = ["no", "matched", "decided"] as const;
  const view = await open(stored({}, { testRule: (body) => { sent.push(body.ad_hoc); return Promise.resolve({ ...REPORT, tried: tried[sent.length - 1] ?? null }); } }));
  const button = byRole(view.host, "button", view.t("rule.test"));
  await click(button);
  assert.ok(descriptionOf(button).includes(view.t("rule.adhoc_missing")));
  const text = byRole(view.host, "textbox", view.t("txn.description"));
  await write(text, " LOJA ");
  await write(byRole(view.host, "textbox", view.t("rule.field_amount")), "-12,5");
  for (const [index, answer] of tried.entries()) {
    await click(button);
    await settle();
    assert.equal(textByTestId(view.host, "editor-adhoc-result"), view.t(`rule.tried_${answer}`));
    await write(text, `LOJA ${String(index)}`);
    assert.equal(textByTestId(view.host, "editor-adhoc-result"), "", "an answer belongs to its line");
  }
  assert.deepEqual(sent[0], { description: "LOJA", amount_minor: 1250, sign: "debit", account_id: "acc" });
  await click(byRole(view.host, "button", view.t("rule.credit")));
  await click(button);
  assert.deepEqual((sent[3] as { sign: string }).sign, "credit");
  view.unmount();
});
