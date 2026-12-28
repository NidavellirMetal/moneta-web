import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { act, useState } from "react";

import type { LedgerActions } from "../../api/ledger.ts";
import { refused } from "../../api/outcome.ts";
import type { RunActions } from "../../api/reclassify.ts";
import type { LineQuery } from "../../domain/filters.ts";
import type { Locale } from "../../domain/format.ts";
import { createI18n } from "../../i18n/index.ts";
import { ledger, ME, part, row } from "../../test/lines.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, press, resize, write } from "../../test/roles.ts";
import { TxnScreen } from "./TxnScreen.tsx";

const LIST = "/transactions";
const NOW = new Date(2099, 3, 15);

function Routed({ start, actions, seen }: { readonly start: string; readonly actions: LedgerActions; readonly seen: string[] }) {
  const [path, setPath] = useState(start);
  return (
    <TxnScreen
      path={path}
      actions={actions}
      me={ME}
      now={NOW}
      onNavigate={(next) => {
        seen.push(next);
        setPath(next);
      }}
    />
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function open(actions: LedgerActions, start = "/transactions", locale: Locale = "pt-PT") {
  const seen: string[] = [];
  const view = await renderWithLocale(<Routed start={start} actions={actions} seen={seen} />, locale);
  await settle();
  const i18n = await createI18n(locale);
  return { ...view, seen, t: i18n.t.bind(i18n) };
}

afterEach(async () => { await resize(1024); });

void test("a wide list shows the labels of each line and what the filters match", async () => {
  const split = row({
    id: "line-2",
    description: "MERCADO & FILHOS",
    amountMinor: -3000,
    allocations: [part(), part({ id: "part-2", scopeId: "s2", categoryId: "c2" }), part({ id: "part-3", scopeId: "s1" })],
  });
  const view = await open(ledger({
    lines: () => Promise.resolve({ rows: [row(), split], next: null, totals: { count: 120, totalMinor: -81234 } }),
  }));
  const [head, first, second] = allByRole(view.host, "row");
  assert.ok(head !== undefined && first !== undefined && second !== undefined);
  assert.deepEqual([...head.children].map((cell) => cell.textContent), ["", "Data", "Descrição", "Âmbito", "Categoria", "Montante"]);
  assert.deepEqual([...first.children].map((cell) => cell.textContent), ["", "02/04/2099", "LOJA TESTE", "Conjunta", "Várias", "-10,00\u00a0€"]);
  assert.equal(second.children[3]?.textContent, "Conjunta, Ana");
  byRole(view.host, "link", `MERCADO & FILHOS${view.t("txn.parts", { count: 3 })}`);
  assert.equal(textByTestId(view.host, "txn-totals"), `${view.t("txn.total", { count: 120 })}-812,34\u00a0€`);
  view.unmount();
});

void test("a phone groups the lines by day and says the labels under each one", async () => {
  await resize(320);
  const view = await open(ledger({
    lines: () => Promise.resolve({ rows: [row(), row({ id: "line-2", valueDate: "2099-04-01", allocations: [part(), part({ id: "p2" })] })], next: null }),
  }), "/transactions", "en");
  byRole(view.host, "list", "April 2, 2099");
  const [other] = allByRole(byRole(view.host, "list", "April 1, 2099"), "link");
  assert.ok(other !== undefined);
  assert.ok(other.textContent.endsWith("Joint · Other · 2 parts"));
  assert.equal(other.getAttribute("href"), "/transactions/line-2");
  view.unmount();
});

void test("a filter goes to the address and to the engine, and a chip takes it away", async () => {
  const asked: LineQuery[] = [];
  const view = await open(ledger({
    lines: (query) => {
      asked.push(query);
      return Promise.resolve({ rows: [], next: null });
    },
  }));
  await write(byRole(view.host, "combobox", view.t("txn.scope")), "s2");
  await settle();
  assert.deepEqual(view.seen, ["/transactions?scope=s2"]);
  assert.deepEqual(asked.at(-1), { limit: 50, scope_ids: ["s2"] });
  await write(byRole(view.host, "combobox", view.t("txn.period")), "last_month");
  await settle();
  assert.deepEqual(asked.at(-1), { limit: 50, from: "2099-03-01", to: "2099-03-31", scope_ids: ["s2"] });
  byRole(view.host, "button", view.t("kit.filter.remove", { label: "Período: março de 2099" }));
  await click(byRole(view.host, "button", view.t("kit.filter.remove", { label: "Âmbito: Ana" })));
  await settle();
  assert.deepEqual(asked.at(-1), { limit: 50, from: "2099-03-01", to: "2099-03-31" });
  await click(byRole(view.host, "link", view.t("kit.filter.clear")));
  assert.equal(view.seen.at(-1), "/transactions");
  view.unmount();
});

void test("the search and the amounts wait until the person is done", async () => {
  const asked: LineQuery[] = [];
  const view = await open(ledger({
    lines: (query) => {
      asked.push(query);
      return Promise.resolve({ rows: [row()], next: null });
    },
  }));
  const search = byRole(view.host, "textbox", view.t("txn.search"));
  await write(search, " café ");
  assert.equal(asked.length, 1);
  await press(search, "Enter");
  await settle();
  assert.equal(asked.at(-1)?.q, "café");
  await click(byRole(view.host, "button", view.t("kit.filter.more")));
  const min = byRole(view.host, "textbox", view.t("txn.min"));
  await write(min, "-50");
  await press(min, "a");
  assert.equal(asked.at(-1)?.amount_min, undefined);
  await press(min, "Enter");
  await settle();
  assert.equal(asked.at(-1)?.amount_min, -5000);
  await write(byRole(view.host, "textbox", view.t("txn.min")), "x");
  await press(byRole(view.host, "textbox", view.t("txn.min")), "Enter");
  await write(byRole(view.host, "textbox", view.t("txn.min")), "");
  await press(byRole(view.host, "textbox", view.t("txn.min")), "Enter");
  await settle();
  assert.equal(asked.at(-1)?.amount_min, undefined);
  view.unmount();
});

void test("the other filters name what they hold, and a subcategory follows its category", async () => {
  const wanted: string[] = [];
  const view = await open(ledger({
    subcategories: (id) => {
      wanted.push(id);
      return Promise.resolve(id === "c2" ? { rows: [{ id: "u1", categoryId: "c2", code: "x", label: { pt: "Farmácia", en: "Pharmacy" } }] } : refused(500, "internal_error"));
    },
  }), "/transactions?category=c2&subcategory=u1&account=acc&tag=g2&source=rule&kind=fee&min=-5000&max=0&split=yes&linked=no&by=me&import=b1&q=loja&to=2099-04-02");
  const chips = allByRole(view.host, "button").map((button) => button.textContent);
  for (const text of [
    "Período: … – 2099-04-02", "Categoria: Saúde", "Subcategoria: Farmácia", "Procurar: loja", "Conta: Conta Teste", "Etiqueta: Férias & Sol",
    "Origem da classificação: Regra", "Tipo: Comissão", "Montante mínimo: -50,00\u00a0€", "Divisão: Com várias partes", "Ligações: Sem ligações", "Confirmado: Por si", "De uma importação",
  ]) {
    assert.ok(chips.includes(text), text);
  }
  await click(byRole(view.host, "button", view.t("kit.filter.more")));
  assert.equal(byRole(view.host, "combobox", view.t("txn.subcategory")).textContent, "TodosFarmácia");
  await write(byRole(view.host, "combobox", view.t("txn.category")), "c1");
  await settle();
  assert.equal(view.seen.at(-1)?.includes("subcategory"), false);
  assert.deepEqual(wanted, ["c2", "c1"]);
  for (const [name, value, query] of [
    ["txn.account", "", "account"], ["txn.tag", "g1", "tag=g1"], ["txn.kind", "other", "kind=other"], ["txn.source", "model", "source=model"],
    ["txn.split", "no", "split=no"], ["txn.linked", "yes", "linked=yes"], ["txn.confirmed", "", "by=me"],
  ] as const) {
    await write(byRole(view.host, "combobox", view.t(name)), value);
    assert.equal(view.seen.at(-1)?.includes(query), value !== "", name);
  }
  view.unmount();
});

void test("two days of the person's own are a period too, and an unknown label is shown as it is", async () => {
  const view = await open(ledger(), "/transactions?category=gone");
  byRole(view.host, "button", view.t("kit.filter.remove", { label: "Categoria: gone" }));
  assert.equal((byRole(view.host, "combobox", view.t("txn.category")) as HTMLSelectElement).value, "gone");
  await write(byRole(view.host, "combobox", view.t("txn.period")), "other");
  assert.equal(view.seen.length, 0);
  const day = (name: string) => [...view.host.querySelectorAll("input[type='date']")].find((input) => input.closest(".field")?.textContent === name);
  const from = day(view.t("txn.from"));
  assert.ok(from instanceof HTMLInputElement);
  await write(from, "2099-04-02");
  assert.equal(view.seen.at(-1), "/transactions?from=2099-04-02&category=gone");
  const to = day(view.t("txn.to"));
  assert.ok(to instanceof HTMLInputElement);
  await write(to, "2099-04-03");
  assert.equal(byRole(view.host, "link", view.t("txn.export")).getAttribute("href"), "/settings/inputs?from=2099-04-02&to=2099-04-03");
  view.unmount();
});

void test("more lines come after the first ones, and a cursor that is gone starts again", async () => {
  const asked: (string | undefined)[] = [];
  const view = await open(ledger({
    lines: ({ cursor }) => {
      asked.push(cursor);
      return Promise.resolve(cursor === "b"
        ? { rows: [row({ id: "line-2", description: "CAFE MODELO" })], next: "c" }
        : cursor === "c" ? refused(422, "invalid_cursor") : { rows: [row()], next: "b" });
    },
  }));
  const more = () => byRole(view.host, "button", view.t("kit.rows.more"));
  await click(more());
  await settle();
  assert.equal(document.activeElement?.textContent, "CAFE MODELO");
  await click(more());
  await settle();
  assert.deepEqual(asked, [undefined, "b", "c", undefined]);
  assert.equal(allByRole(view.host, "row").length, 2);
  assert.ok(allByRole(view.host, "alert").every((alert) => alert.textContent === ""));
  view.unmount();
});

void test("nothing registered leads to the import, and a failed read can be asked again", async () => {
  let calls = 0;
  const empty = await open(ledger({ lines: () => Promise.resolve({ rows: [], next: null }) }), "/transactions", "en");
  assert.equal(byRole(empty.host, "link", empty.t("nav.import")).getAttribute("href"), "/import");
  assert.ok(textByTestId(empty.host, "txn-empty").startsWith(empty.t("txn.empty")));
  empty.unmount();
  const view = await open(ledger({
    lines: () => {
      calls += 1;
      return Promise.resolve(calls === 1 ? refused(503, "database_unavailable") : { rows: [row()], next: null });
    },
  }));
  assert.ok(textByTestId(view.host, "txn-list-error").includes(view.t("txn.what")));
  await click(byRole(view.host, "button", view.t("remote.retry")));
  await settle();
  byRole(view.host, "link", "LOJA TESTE");
  view.unmount();
  const names = await open(ledger({ catalog: () => Promise.resolve(refused(503, "database_unavailable")) }));
  assert.ok(textByTestId(names.host, "txn-error").includes(names.t("errors:database_unavailable")));
  names.unmount();
});

void test("the rules run again over a period that the person chooses", async () => {
  const asked: unknown[] = [];
  const visited: string[] = [];
  const no = () => Promise.resolve(refused(404, "not_found"));
  const runs: RunActions = {
    preview: (window) => {
      asked.push(window);
      return Promise.resolve({ id: "r1" });
    },
    list: no,
    state: no,
    load: no,
    apply: no,
    revert: no,
  };
  const view = await renderWithLocale(<TxnScreen path={LIST} actions={ledger()} runs={runs} me={ME} onNavigate={(path) => { visited.push(path); }} />, "pt-PT");
  await settle();
  const { t } = await createI18n("pt-PT");
  await click(byRole(view.host, "button", t("run.reapply")));
  const dialog = byRole(view.host, "dialog");
  const go = byRole(dialog, "button", t("run.preview"));
  await click(go);
  assert.equal(asked.length, 0);
  assert.equal(descriptionOf(go), t("txn.window"));
  const [from, to] = dialog.querySelectorAll<HTMLInputElement>("input[type='date']");
  assert.ok(from !== undefined && to !== undefined);
  await write(from, "2099-01-01");
  await write(to, "2099-03-31");
  await click(byRole(dialog, "checkbox", t("run.manual")));
  await click(byRole(dialog, "button", t("run.preview")));
  await settle();
  assert.deepEqual(asked, [{ from: "2099-01-01", to: "2099-03-31", accountId: "", includeManual: true }]);
  assert.equal(visited[0]?.startsWith("/rules/runs/r1?"), true);
  view.unmount();
});
