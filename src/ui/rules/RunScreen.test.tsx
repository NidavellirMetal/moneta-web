import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { act } from "react";

import { refused } from "../../api/outcome.ts";
import type { RunActions, RunPage } from "../../api/reclassify.ts";
import type { DiffRow, Part, RunView } from "../../domain/reclassify.ts";
import { createI18n } from "../../i18n/index.ts";
import { CATALOG } from "../../test/lines.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { rulesOf, runsOf, runView, settle } from "../../test/rules.ts";
import { RunScreen } from "./RunScreen.tsx";

const PATH = "/rules/runs/p1?from=2099-01-01&to=2099-01-31&manual=0";

function part(over: Partial<Part> = {}): Part {
  return { scope: "conjunta", category: "varias", subcategory: "", beneficiaryId: null, tags: [], amount: -1000, source: "rule", ...over };
}

const LABEL: DiffRow = {
  txnId: "t1",
  before: [part()],
  after: [part({ category: "saude", subcategory: "farmacia", beneficiaryId: "m1", tags: ["viagemteste"] })],
  scopeChange: false,
  applied: false,
};

const SCOPE: DiffRow = {
  txnId: "t2",
  before: [part({ amount: -2500 })],
  after: [part({ amount: -1500 }), part({ amount: -1000, scope: "ana" })],
  scopeChange: true,
  applied: false,
};

function page(run: Partial<RunView> = {}, over: Partial<RunPage> = {}): RunPage {
  return { run: runView(run), ruleName: null, rows: [LABEL, SCOPE], catalog: CATALOG, complete: true, ...over };
}

async function open(over: Partial<RunActions> = {}, path = PATH) {
  const visited: string[] = [];
  const view = await renderWithLocale(
    <RunScreen path={path} actions={runsOf({ load: () => Promise.resolve(page()), ...over })} names={rulesOf()} onNavigate={(to) => { visited.push(to); }} />,
    "pt-PT",
  );
  await settle();
  const { t } = await createI18n("pt-PT");
  const push = async (name: string, host: ParentNode = view.host) => {
    await click(byRole(host, "button", name));
    await settle();
  };
  const apply = () => byRole(view.host, "button", t("run.apply"));
  return { ...view, t, visited, push, apply };
}

void test("a line shows every label that changes, and an amount only where it is split", async () => {
  const view = await open();
  assert.match(textByTestId(view.host, "run-row-t1"), /AntesConjunta › VáriasDepoisConjunta › Saúde › Farmácia · Ana Modelo · viagemteste/u);
  assert.match(textByTestId(view.host, "run-row-t2"), /DepoisConjunta › Várias \(-?15,00\s€\) \+ Ana › Várias \(-?10,00\s€\)/u);
  assert.match(textByTestId(view.host, "run-facts"), /Todas as regrasPor aplicar.*De 01\/01\/2099 a 31\/01\/2099Mudariam2Mudam de âmbito1Ficam iguais5/u);
  const [first] = allByRole(view.host, "link", view.t("run.open_line"));
  assert.ok(first !== undefined);
  await click(first);
  assert.deepEqual(view.visited, ["/transactions/t1"]);
  view.unmount();
});

void test("nothing is applied before the person accepts, and a scope change asks for the totals", async () => {
  const sent: Parameters<RunActions["apply"]>[] = [];
  let status = "previewed";
  const view = await open({
    load: () => Promise.resolve(page({ status })),
    apply: (...given) => { sent.push(given); status = "applied"; return Promise.resolve({ status: "applying", written: 2, jobId: "j1" }); },
  });
  await click(view.apply());
  assert.ok(descriptionOf(view.apply()).includes(view.t("run.pick_first")));
  await click(byRole(view.host, "checkbox", view.t("run.accept_all")));
  const [box] = allByRole(byRole(view.host, "list", view.t("run.scope_section", { count: 1 })), "checkbox");
  assert.ok(box !== undefined);
  await click(box);
  await click(view.apply());
  const dialog = byRole(view.host, "dialog", view.t("txn.scope_title"));
  assert.match(dialog.textContent, /Conjunta: 2 movimentos-?25,00\s€/u);
  assert.match(dialog.textContent, /Ana: 1 movimento-?10,00\s€/u);
  assert.equal(sent.length, 0);
  await view.push(view.t("run.confirm"), dialog);
  assert.deepEqual(
    sent.map(([id, hash, body]) => [id, hash, body.accept_label_changes, body.accepted_scope_change_ids, body.attestation?.total_minor]),
    [["p1", "abc", true, ["t2"], -3500]],
  );
  assert.equal(textByTestId(view.host, "run-done"), view.t("run.written", { count: 2 }));
  assert.equal(allByRole(view.host, "button", view.t("run.apply")).length, 0);
  view.unmount();
});

void test("labels that a person chose need the number, also without it in the address", async () => {
  const sent: unknown[] = [];
  const view = await open({
    load: () => Promise.resolve(page({}, { rows: [{ ...LABEL, before: [part({ source: "manual" })] }] })),
    apply: (...given) => { sent.push(given); return Promise.resolve(refused(503, "database_unavailable")); },
  }, "/rules/runs/p1");
  await click(byRole(view.host, "checkbox", view.t("run.accept_all")));
  await click(view.apply());
  assert.ok(descriptionOf(view.apply()).includes(view.t("run.type_first")));
  await write(byRole(view.host, "textbox", view.t("run.typed", { count: 2 })), "2");
  await click(view.apply());
  await settle();
  assert.equal(sent.length, 1);
  assert.ok(textByTestId(view.host, "run-write-error").includes(view.t("errors:database_unavailable")));
  view.unmount();
});

void test("a preview that the page cannot show whole cannot be applied, and says why", async () => {
  const view = await open({ load: () => Promise.resolve(page({}, { complete: false })) });
  await click(byRole(view.host, "checkbox", view.t("run.accept_all")));
  assert.ok(descriptionOf(view.apply()).includes(view.t("run.too_many")));
  view.unmount();
});

void test("a run that stopped halfway can go on or be undone", async () => {
  const undone: string[] = [];
  const view = await open({
    load: () => Promise.resolve(page({ status: undone.length === 0 ? "failed" : "reverted", skippedModified: 1 })),
    revert: (id) => { undone.push(id); return Promise.resolve({ reverted: 3, skipped: 1 }); },
  });
  assert.ok(view.host.textContent.includes(view.t("run.failed_text")));
  assert.match(textByTestId(view.host, "run-facts"), /Mudados entretanto1/u);
  assert.ok(view.apply() instanceof HTMLElement);
  await view.push(view.t("run.revert"));
  const dialog = byRole(view.host, "dialog", view.t("run.undo_title"));
  assert.deepEqual(undone, []);
  await view.push(view.t("run.revert"), dialog);
  assert.deepEqual(undone, ["p1"]);
  assert.equal(textByTestId(view.host, "run-done"), view.t("run.reverted_count", { restored: 3, skipped: 1 }));
  assert.equal(allByRole(view.host, "button", view.t("run.revert")).length, 0);
  view.unmount();
});

void test("a refused undo stays in its dialog", async () => {
  const view = await open({ load: () => Promise.resolve(page({ status: "applied" })), revert: () => Promise.resolve(refused(503, "database_unavailable")) });
  assert.equal(allByRole(view.host, "checkbox").length, 0);
  await view.push(view.t("run.revert"));
  const dialog = byRole(view.host, "dialog", view.t("run.undo_title"));
  await view.push(view.t("run.revert"), dialog);
  assert.ok(byRole(dialog, "alert").textContent.includes(view.t("errors:database_unavailable")));
  view.unmount();
});

void test("an old preview of one rule asks for a new one of the same rule", async () => {
  const asked: unknown[] = [];
  const view = await open({
    load: () => Promise.resolve(page({ ruleId: "r2" }, { ruleName: "Farmácia", rows: [LABEL] })),
    apply: () => Promise.resolve(refused(409, "preview_stale")),
    preview: (window, rule) => { asked.push([window.from, window.to, rule]); return Promise.resolve({ id: "p2" }); },
  });
  assert.match(textByTestId(view.host, "run-facts"), /^Só a regra Farmácia/u);
  await click(byRole(view.host, "checkbox", view.t("run.accept_all")));
  await view.push(view.t("run.apply"));
  assert.ok(textByTestId(view.host, "run-stale").includes(view.t("run.stale")));
  assert.equal(allByRole(view.host, "button", view.t("run.apply")).length, 0);
  await view.push(view.t("run.again"));
  const dialog = byRole(view.host, "dialog", view.t("run.apply_rule", { name: "Farmácia" }));
  await view.push(view.t("run.preview"), dialog);
  assert.deepEqual(asked, [["2099-01-01", "2099-01-31", "r2"]]);
  assert.deepEqual(view.visited, ["/rules/runs/p2?from=2099-01-01&to=2099-01-31&manual=0"]);
  view.unmount();
});

void test("the page follows an apply until it is done, and stops asking after a minute", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const later = async () => {
    await act(async () => {
      mock.timers.tick(2000);
      await Promise.resolve();
    });
    await settle();
  };
  try {
    let asks = 0;
    let done = false;
    const view = await open({
      load: () => Promise.resolve(page({ status: done ? "applied" : "applying" })),
      state: () => { asks += 1; done = asks > 31; return Promise.resolve(runView({ status: done ? "applied" : "applying" })); },
    });
    assert.equal(textByTestId(view.host, "run-applying"), view.t("run.applying_now"));
    for (let turn = 0; turn < 40; turn += 1) {
      await later();
    }
    assert.equal(asks, 31);
    assert.ok(textByTestId(view.host, "run-applying").includes(view.t("run.applying_late")));
    await view.push(view.t("bench.check_again"));
    assert.equal(textByTestId(view.host, "run-applying"), "");
    assert.match(textByTestId(view.host, "run-facts"), /Aplicada/u);
    view.unmount();
  } finally {
    mock.timers.reset();
  }
});

void test("a preview without a change says so and asks for nothing", async () => {
  const view = await open({ load: () => Promise.resolve(page({ wouldChange: 0, scopeChanges: 0, skippedManual: 12 }, { rows: [] })) });
  assert.equal(textByTestId(view.host, "run-nothing"), view.t("run.nothing"));
  assert.equal(allByRole(view.host, "button", view.t("run.apply")).length, 0);
  view.unmount();
});
