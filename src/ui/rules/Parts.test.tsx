import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { act } from "react";

import { refused } from "../../api/outcome.ts";
import type { BenchActions } from "../../api/workbench.ts";
import type { Alias, Finding, ImportPlan, Suggestion } from "../../domain/workbench.ts";
import { takeProposal } from "../../domain/workbench.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, nameOf, resize, write } from "../../test/roles.ts";
import { benchOf, rulesOf, runsOf, runView, settle } from "../../test/rules.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { RulesScreen } from "./RulesScreen.tsx";

const NOW = new Date(2099, 0, 10);

async function open(path: string, over: Partial<BenchActions> = {}, runs = runsOf()) {
  const visited: string[] = [];
  const view = await renderWithLocale(
    <ToastProvider><RulesScreen path={path} actions={rulesOf()} bench={benchOf(over)} runs={runs} now={NOW} onNavigate={(to) => { visited.push(to); }} /></ToastProvider>,
    "pt-PT",
  );
  await settle();
  const { t } = await createI18n("pt-PT");
  const push = async (name: string, host: ParentNode = view.host) => {
    await click(byRole(host, "button", name));
    await settle();
  };
  return { ...view, t, visited, push, said: () => allByRole(view.host, "status").map((node) => node.textContent).join(" ") };
}

const later = async (ms: number) => {
  await act(async () => {
    mock.timers.tick(ms);
    await Promise.resolve();
  });
  await settle();
};

function suggestion(over: Partial<Suggestion> = {}): Suggestion {
  return { id: "s1", merchant: "LOJA TESTE", sign: "debit", support: 6, shareBp: 9500, snoozeUntil: "", ...over };
}

const SUGGESTED = [suggestion(), suggestion({ id: "s2", merchant: "CAFE MODELO", sign: "credit", support: 1, snoozeUntil: "2099-02-01" })];

void test("a suggestion that was put off waits below, and is not counted", async () => {
  const view = await open("/rules/suggestions", { suggestions: () => Promise.resolve({ items: SUGGESTED, complete: false }) });
  const tab = allByRole(byRole(view.host, "navigation", view.t("bench.tabs")), "link").find((link) => link.getAttribute("aria-current") === "page");
  assert.match(tab?.textContent ?? "", /Sugestões\D*1/u);
  assert.match(view.host.textContent, /6 débitos com a mesma classificação, 95 % dos casos/u);
  assert.match(textByTestId(view.host, "suggestions-later"), /CAFE MODELO1 crédito com a mesma classificação.*Volta em 01\/02\/2099/u);
  assert.equal(textByTestId(view.host, "suggestions-partial"), view.t("bench.partial", { count: 2 }));
  assert.equal(allByRole(view.host, "button", `${view.t("bench.snooze")}: CAFE MODELO`).length, 0);
  view.unmount();
});

void test("a suggestion opens the editor with its draft, and does not count before that rule is saved", async () => {
  const draft = { match: { all: [] }, action: null, suggestion_id: "s1" };
  const view = await open("/rules/suggestions", { suggestions: () => Promise.resolve({ items: SUGGESTED, complete: true }), accept: () => Promise.resolve({ draft }) });
  await view.push(`${view.t("bench.accept")}: LOJA TESTE`);
  assert.deepEqual([view.visited, takeProposal()], [["/rules/new"], draft]);
  view.unmount();
});

void test("a suggestion can wait at once, and a refusal for good asks first", async () => {
  const sent: unknown[] = [];
  const view = await open("/rules/suggestions", {
    suggestions: () => Promise.resolve({ items: sent.length === 0 ? SUGGESTED : [suggestion({ id: "s3", merchant: "BAR" })], complete: true }),
    dismiss: (...given) => { sent.push(given); return Promise.resolve(sent.length === 2 ? refused(503, "database_unavailable") : { status: "dismissed" }); },
  });
  await view.push(`${view.t("bench.snooze")}: LOJA TESTE`);
  assert.ok(view.said().includes(view.t("bench.snoozed", { merchant: "LOJA TESTE" })));
  assert.ok(document.activeElement !== document.body, "the focus does not fall off the page with the row");
  await view.push(`${view.t("bench.never")}: BAR`);
  const dialog = byRole(view.host, "dialog", view.t("bench.never_title", { merchant: "BAR" }));
  assert.ok(document.activeElement === byRole(dialog, "button", view.t("kit.cancel")));
  await view.push(view.t("bench.never"), dialog);
  assert.ok(byRole(dialog, "alert").textContent.includes(view.t("errors:database_unavailable")));
  await view.push(view.t("bench.never"), dialog);
  assert.deepEqual(sent, [["s1", true], ["s3", false], ["s3", false]]);
  view.unmount();
});

function finding(code: string, refs: readonly string[] = [], over: Partial<Finding> = {}): Finding {
  return { id: `${code}-1`, ruleId: "r1", code, refs, rulesetVersion: 4, ...over };
}

void test("every problem has a name, a way to correct it, and what it points at", async () => {
  const view = await open("/rules/diagnostics", {
    findings: () => Promise.resolve({
      items: [
        finding("conflict", ["r2"]),
        finding("unreachable"),
        finding("never_matched", [], { ruleId: "gone" }),
        finding("high_override", ["conjunta/saude/|ana/varias/x"]),
        finding("stale_reference", ["saude", "m1", "viagemteste"]),
        finding("broad_match"),
        finding("novidade"),
      ],
      complete: true,
    }),
  });
  assert.match(textByTestId(view.host, "findings-conflict"), /Contradiz outra.*Renda.*Decide antes: Farmácia/u);
  await click(byRole(view.host, "link", "Farmácia"));
  assert.deepEqual(view.visited, ["/rules/r2"]);
  assert.match(textByTestId(view.host, "findings-high_override"), /Escolhido em vez da proposta: Conjunta › Saúde \+ Ana › Várias › x/u);
  assert.match(textByTestId(view.host, "findings-stale_reference"), /Arquivado: Saúde, Metade, viagemteste/u);
  assert.match(textByTestId(view.host, "findings-never_matched"), /Sem uso.*Ver a regra/u);
  for (const code of ["unreachable", "broad_match"] as const) {
    assert.ok(textByTestId(view.host, `findings-${code}`).includes(view.t(`bench.fix_${code}`)));
  }
  assert.match(textByTestId(view.host, "findings-novidade"), /novidade/u);
  assert.equal(textByTestId(view.host, "findings-old"), "");
  view.unmount();
});

void test("the page follows a check until it is done, and then reads the problems again", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let asks = 0;
    let reads = 0;
    const view = await open("/rules/diagnostics", {
      findings: () => { reads += 1; return Promise.resolve({ items: reads === 1 ? [finding("conflict", [], { rulesetVersion: 3 })] : [], complete: true }); },
      job: () => { asks += 1; return Promise.resolve(asks === 1 ? refused(503, "database_unavailable") : { state: asks < 4 ? "waiting" : "done" }); },
    });
    assert.equal(textByTestId(view.host, "findings-old"), view.t("bench.check_old"));
    await view.push(view.t("bench.run"));
    assert.equal(textByTestId(view.host, "findings-job"), view.t("bench.checking"));
    await view.push(view.t("bench.run"));
    assert.equal(asks, 1, "a second press does not ask for a second check");
    for (let turn = 0; turn < 3; turn += 1) {
      await later(2000);
    }
    assert.equal(textByTestId(view.host, "findings-job"), view.t("bench.checked"));
    assert.ok(textByTestId(view.host, "findings-empty").includes(view.t("bench.no_findings")));
    await later(60000);
    assert.deepEqual([asks, reads], [4, 2]);
    view.unmount();
  } finally {
    mock.timers.reset();
  }
});

void test("a check that takes more than a minute waits for the person, and a dead one says so", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let asks = 0;
    const view = await open("/rules/diagnostics", { job: () => { asks += 1; return Promise.resolve({ state: asks <= 31 ? "waiting" : "dead" }); } });
    await view.push(view.t("bench.run"));
    for (let turn = 0; turn < 30; turn += 1) {
      await later(2000);
    }
    assert.ok(textByTestId(view.host, "findings-job").includes(view.t("bench.check_late")));
    await later(60000);
    assert.equal(asks, 31, "the page stops asking");
    await view.push(view.t("bench.check_again"));
    assert.equal(textByTestId(view.host, "findings-job-error"), view.t("bench.check_failed"));
    view.unmount();
  } finally {
    mock.timers.reset();
  }
});

void test("the runs say which rules ran and what happened, and open their page", async () => {
  const runs = runsOf({
    list: () => Promise.resolve({
      items: [runView({ status: "applied", rulesetVersion: 3 }), runView({ id: "p2", ruleId: "r2", status: "failed" }), runView({ id: "p3", ruleId: "gone", status: "novidade" })],
      complete: false,
    }),
  });
  const view = await open("/rules/runs", {}, runs);
  const rows = allByRole(view.host, "row").map((row) => row.textContent);
  assert.match(rows[1] ?? "", /Só a regra Farmácia.*Parou a meio/u);
  assert.match(rows[2] ?? "", /Só a regra que já não está na lista.*Estado desconhecido/u);
  assert.match(rows[3] ?? "", /Todas as regras.*Aplicada/u);
  assert.equal(textByTestId(view.host, "runs-partial"), view.t("bench.partial", { count: 3 }));
  await click(byRole(view.host, "link", "Só a regra Farmácia"));
  assert.deepEqual(view.visited, ["/rules/runs/p2"]);
  await view.push(view.t("run.reapply"));
  byRole(view.host, "dialog", view.t("run.reapply"));
  view.unmount();
  await resize(360);
  try {
    const phone = await open("/rules/runs", {}, runs);
    assert.match(phone.host.textContent, /Farmácia.*2 mudanças, versão 4 das regras/u);
    phone.unmount();
    const none = await open("/rules/runs");
    assert.ok(textByTestId(none.host, "runs-empty").includes(none.t("run.empty")));
    none.unmount();
  } finally {
    await resize(1024);
  }
});

const ALIASES: readonly Alias[] = [
  { id: "a1", pattern: "LOJA*", regex: false, canonical: "Loja", priority: 0 },
  { id: "a2", pattern: "^CAFE", regex: true, canonical: "Café", priority: 5 },
];

void test("a merchant name says what is wrong before it is sent, and an edit keeps the rest", async () => {
  const sent: unknown[] = [];
  const view = await open("/rules/merchants", {
    aliases: () => Promise.resolve({ items: ALIASES, complete: true }),
    saveAlias: (...given) => { sent.push(given); return Promise.resolve(sent.length === 1 ? refused(422, "rule_invalid") : { ...ALIASES[0], ...given[1] } as Alias); },
  });
  assert.deepEqual(allByRole(view.host, "row").slice(1).map((row) => row.textContent.slice(0, 5)), ["^CAFE", "LOJA*"]);
  await view.push(view.t("bench.add"));
  const fresh = byRole(view.host, "dialog", view.t("bench.add"));
  await write(byRole(fresh, "textbox", view.t("bench.priority")), "-1");
  await view.push(view.t("rule.save"), fresh);
  assert.deepEqual(sent, []);
  for (const [field, problem] of [["pattern", "pattern_needed"], ["canonical", "canonical_needed"], ["priority", "priority_needed"]] as const) {
    assert.ok(descriptionOf(byRole(fresh, "textbox", view.t(`bench.${field}`))).includes(view.t(`bench.${problem}`)), field);
  }
  await write(byRole(fresh, "textbox", view.t("bench.priority")), "0");
  await view.push(view.t("kit.cancel"), fresh);
  await view.push(`${view.t("rule.edit")}: LOJA*`);
  const dialog = byRole(view.host, "dialog", view.t("bench.alias_edit"));
  await write(byRole(dialog, "textbox", view.t("bench.canonical")), " Loja Teste ");
  await view.push(view.t("rule.save"), dialog);
  assert.ok(byRole(dialog, "alert").textContent.includes(view.t("errors:rule_invalid")));
  await view.push(view.t("rule.save"), dialog);
  assert.deepEqual(sent[1], ["a1", { pattern: "LOJA*", canonical: "Loja Teste", priority: 0, is_regex: false }]);
  assert.ok(view.said().includes(view.t("bench.alias_saved")));
  view.unmount();
});

void test("a merchant name goes only after a question", async () => {
  const gone: string[] = [];
  await resize(360);
  try {
    const view = await open("/rules/merchants", {
      aliases: () => Promise.resolve({ items: gone.length === 0 ? ALIASES : [], complete: gone.length > 0 }),
      deleteAlias: (id) => { gone.push(id); return Promise.resolve({ ok: true }); },
    });
    assert.match(byRole(view.host, "list", view.t("bench.merchants")).textContent, /Café\^CAFEExpressão regular, prioridade 5/u);
    assert.equal(textByTestId(view.host, "aliases-partial"), view.t("bench.partial", { count: 2 }));
    await view.push(`${view.t("bench.remove")}: LOJA*`);
    await view.push(view.t("bench.remove"), byRole(view.host, "dialog", view.t("bench.alias_remove", { pattern: "LOJA*" })));
    assert.deepEqual(gone, ["a1"]);
    assert.ok(textByTestId(view.host, "aliases-empty").includes(view.t("bench.no_aliases")));
    view.unmount();
  } finally {
    await resize(1024);
  }
});

const FILE = {
  format: "moneta-rules", schema_version: 1, exported_at: "2099-01-01",
  groups: [], rules: [{ name: "Renda" }, { name: "Café" }], split_templates: [], merchant_aliases: [],
};

function plan(over: Partial<ImportPlan> = {}): ImportPlan {
  return {
    groups: [{ op: "create", name: "Casa", source: "Casa" }],
    rules: [{ op: "rename", name: "Renda (2)", source: "Renda" }, { op: "replace", name: "Café", source: "Café" }],
    templates: [{ op: "skip", name: "Metade", source: "Metade" }],
    aliases: [{ op: "novidade", name: "LOJA*", source: "" }],
    errors: [],
    ...over,
  };
}

async function drop(host: ParentNode, text: string) {
  const input = host.querySelector("input[type='file']");
  assert.ok(input !== null);
  Object.defineProperty(input, "files", { configurable: true, value: [new window.File([text], "regras.json", { type: "application/json" })].map((file) => Object.assign(file, { text: () => Promise.resolve(text) })) });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
}

void test("a file shows its plan, another choice asks again, and it is applied once", async () => {
  const sent: unknown[] = [];
  const view = await open("/rules/exchange", { importRules: (mode, conflict) => { sent.push([mode, conflict]); return Promise.resolve(plan()); } });
  await drop(view.host, "not json");
  assert.match(view.host.textContent, /Este ficheiro não é uma cópia das regras\./u);
  await drop(view.host, JSON.stringify(FILE));
  const rows = allByRole(byRole(view.host, "table"), "row").map((row) => row.textContent);
  assert.match(rows[2] ?? "", /Renda \(2\) \(no ficheiro: Renda\)Regra.*Criar com outro nome/u);
  assert.match(rows[4] ?? "", /MetadeModelo de divisão.*Ignorar/u);
  await write(byRole(view.host, "combobox", view.t("bench.name_conflict")), "replace");
  await settle();
  await view.push(view.t("bench.apply"));
  assert.deepEqual(sent, [["preview", "skip"], ["preview", "replace"], ["apply", "replace"]]);
  assert.equal(textByTestId(view.host, "rules-import-done"), view.t("bench.imported", { created: 2, replaced: 1, skipped: 1 }));
  assert.equal(allByRole(view.host, "button", view.t("bench.apply")).length, 0, "the same file cannot come in twice");
  view.unmount();
});

void test("a file with a problem names the entry and cannot be applied", async () => {
  const sent: string[] = [];
  const view = await open("/rules/exchange", {
    importRules: (mode) => { sent.push(mode); return Promise.resolve(plan({ errors: [{ pointer: "/rules/1/match", code: "rule_invalid" }, { pointer: "/schema", code: "rule_invalid" }] })); },
  });
  await drop(view.host, JSON.stringify(FILE));
  const problems = byRole(view.host, "group", view.t("bench.plan_problems"));
  assert.match(problems.textContent, /Regra «Café»: .*\/schema: /u);
  const apply = byRole(view.host, "button", view.t("bench.apply"));
  assert.ok(descriptionOf(apply).includes(view.t("bench.plan_blocked")));
  await click(apply);
  assert.deepEqual(sent, ["preview"]);
  view.unmount();
});

void test("the export says what the file holds, and a refusal is not silent", async () => {
  const answers = [refused(503, "database_unavailable"), { ...FILE, format: "moneta-rules" as const, schema_version: 1 as const }];
  const view = await open("/rules/exchange", { exportRules: () => Promise.resolve(answers.shift() ?? refused(404, "not_found")) });
  await view.push(view.t("bench.download"));
  assert.ok(textByTestId(view.host, "rules-export-error").includes(view.t("errors:database_unavailable")));
  await view.push(view.t("bench.download"));
  assert.match(view.host.textContent, /Ficheiro transferido: moneta-rules-\d{4}-\d{2}-\d{2}\.moneta-rules\.json/u);
  view.unmount();
});

void test("every part of the page has its own link", async () => {
  const view = await open("/rules/merchants");
  assert.deepEqual(
    allByRole(byRole(view.host, "navigation", view.t("bench.tabs")), "link").map((link) => [nameOf(link), link.getAttribute("href")]),
    [["Regras", "/rules"], ["Sugestões", "/rules/suggestions"], ["Diagnóstico", "/rules/diagnostics"], ["Aplicações", "/rules/runs"], ["Comerciantes", "/rules/merchants"], ["Importar e exportar", "/rules/exchange"]],
  );
  view.unmount();
});
