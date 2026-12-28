import assert from "node:assert/strict";
import { test } from "node:test";

import { act, createElement } from "react";

import type { ImportActions } from "../../api/imports.ts";
import { refused } from "../../api/outcome.ts";
import { importActionsOf, importRow } from "../../test/imports.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, nameOf } from "../../test/roles.ts";
import { History } from "./History.tsx";

async function settle(): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

async function shown(change: Partial<ImportActions> = {}, went: string[] = []) {
  const view = await renderWithLocale(createElement(History, { actions: importActionsOf(change), onNavigate: (to: string) => { went.push(to); } }), "en");
  await settle();
  return view;
}

const press = async (host: ParentNode, name: string) => {
  await click(byRole(host, "button", name));
  await settle();
};

void test("the history names each file, its days, its state, and what can be done", async () => {
  const went: string[] = [];
  const view = await shown({
    history: () => Promise.resolve({
      rows: [
        importRow(),
        importRow({ id: "b2", fileName: "outubro.pdf", status: "done", pending: 0, to: "2026-11-01" }),
        importRow({ id: "b3", fileName: "engano.csv", status: "reverted", pending: 0, confirmed: 0, from: "", to: "" }),
        importRow({ id: "b4", fileName: "novo.csv", status: "later", pending: 0, confirmed: 0 }),
      ],
      next: null,
    }),
  }, went);
  const table = byRole(view.host, "table");
  assert.equal(allByRole(table, "columnheader").length, 5);
  const [, first, second, third, fourth] = allByRole(table, "row").map((row) => row.textContent);
  assert.match(first ?? "", /extrato\.csv.*Nov 1, 2026 – Nov 30, 2026.*250.*13 to confirm/u);
  assert.match(second ?? "", /outubro\.pdf.*Conta Casa · Nov 1, 2026250/u);
  assert.match(third ?? "", /engano\.csv.*Reverted$/u);
  assert.match(fourth ?? "", /later/u);
  await click(byRole(table, "link", "Continue extrato.csv"));
  await click(byRole(table, "link", "See transactions outubro.pdf"));
  assert.deepEqual(went, ["/review?batch=b1", "/transactions?import=b2"]);
  assert.deepEqual(allByRole(table, "button").map(nameOf), ["Revert extrato.csv", "Revert outubro.pdf", "Revert novo.csv"]);
  view.unmount();
});

void test("a revert says what it deletes, and then what it did", async () => {
  const asked: unknown[] = [];
  let reads = 0;
  const view = await shown({
    history: () => {
      reads += 1;
      return Promise.resolve({ rows: [importRow({ status: reads === 1 ? "open" : "reverted", confirmed: 230 })], next: null });
    },
    revert: (...given) => {
      asked.push(given);
      return Promise.resolve({ unlinked: 2, reopened: 1 });
    },
  });
  await press(view.host, "Revert extrato.csv");
  const dialog = byRole(view.host, "dialog", "Revert extrato.csv?");
  assert.match(dialog.textContent, /It deletes 230 registered transactions\. It deletes 13 lines to confirm\. You can import the file again\./u);
  assert.equal(document.activeElement?.getAttribute("data-testid"), "import-revert-cancel");
  await press(dialog, "Revert the import");
  assert.deepEqual(asked, [["b1", false]]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  assert.equal(textByTestId(view.host, "import-effects"), "extrato.csv: import reverted. 2 links to other transactions were removed. 1 line of another import is back in Review.");
  assert.equal(reads, 2);
  view.unmount();
});

void test("a line that was changed after it was registered asks a second time", async () => {
  const forced: boolean[] = [];
  const went: string[] = [];
  const view = await shown({
    revert: (_, force) => {
      forced.push(force);
      return Promise.resolve(force ? { unlinked: 0, reopened: 0 } : refused(409, "edited_after_confirm"));
    },
  }, went);
  await press(view.host, "Revert extrato.csv");
  await press(byRole(view.host, "dialog"), "Revert the import");
  const second = byRole(view.host, "dialog", "Some transactions were changed");
  assert.match(second.textContent, /extrato\.csv/u);
  await click(byRole(second, "link", "See transactions"));
  assert.deepEqual([went, forced], [["/transactions?import=b1"], [false]]);
  await press(second, "Revert anyway");
  assert.deepEqual(forced, [false, true]);
  assert.equal(textByTestId(view.host, "import-effects"), "extrato.csv: import reverted.");
  view.unmount();
});

void test("the second question names the transactions that were changed", async () => {
  const went: string[] = [];
  const edited_lines = [{ id: "t1", value_date: "2026-11-03", description: "LOJA TESTE", amount_minor: -1050 }];
  const view = await shown({ revert: () => Promise.resolve(refused(409, "edited_after_confirm", { edited_count: 3, edited_lines })) }, went);
  await press(view.host, "Revert extrato.csv");
  await press(byRole(view.host, "dialog"), "Revert the import");
  const second = byRole(view.host, "dialog", "Some transactions were changed");
  assert.match(textByTestId(second, "import-revert-lines"), /LOJA TESTE.*10\.50.*Nov 3, 2026/u);
  assert.match(second.textContent, /And 2 more\./u);
  await click(byRole(byRole(second, "group", "Changed transactions"), "link"));
  assert.deepEqual(went, ["/transactions/t1?import=b1"]);
  view.unmount();
});

void test("another refusal stays in the dialog, and the person can leave it", async () => {
  const view = await shown({ history: () => Promise.resolve({ rows: [importRow({ confirmed: 0, pending: 0 })], next: null }), revert: () => Promise.resolve(refused(409, "conflict")) });
  await press(view.host, "Revert extrato.csv");
  assert.doesNotMatch(byRole(view.host, "dialog").textContent, /deletes/u);
  await press(byRole(view.host, "dialog"), "Revert the import");
  assert.notEqual(textByTestId(view.host, "import-revert-failure"), "");
  await click(byRole(view.host, "button", "Cancel"));
  assert.equal(allByRole(view.host, "dialog").length, 0);
  view.unmount();
});

void test("an empty history leads to the upload, and a refused one can be read again", async () => {
  let reads = 0;
  const went: string[] = [];
  const view = await shown({ history: () => Promise.resolve(reads++ === 0 ? refused(503, "busy") : { rows: [], next: null }) }, went);
  assert.match(textByTestId(view.host, "import-history-error"), /imports/u);
  await press(view.host, "Try again");
  assert.match(textByTestId(view.host, "import-empty"), /No imports\./u);
  await click(byRole(view.host, "link", "Import"));
  assert.deepEqual(went, ["/import"]);
  view.unmount();
});
