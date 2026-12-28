import assert from "node:assert/strict";
import { test } from "node:test";

import { refused } from "../../api/outcome.ts";
import type { BenchActions } from "../../api/workbench.ts";
import type { Revision } from "../../domain/workbench.ts";
import { createI18n } from "../../i18n/index.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click } from "../../test/roles.ts";
import { benchOf, rulesOf, says, settle } from "../../test/rules.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { History } from "./History.tsx";

const PATH = "/rules/r1/history";
const ACTION = { type: "classify", category_code: "saude", subcategory_code: "farmacia" };

function revision(version: number, over: Partial<Revision> = {}): Revision {
  return { version, note: "", at: "2099-01-01T10:00:00Z", by: "user-2", fields: [], match: says(`LOJA ${String(version)}`), action: ACTION, ...over };
}

async function open(items: readonly Revision[], over: Partial<BenchActions> = {}) {
  const visited: string[] = [];
  const view = await renderWithLocale(
    <ToastProvider><History path={PATH} actions={benchOf({ revisions: () => Promise.resolve({ items }), ...over })} names={rulesOf()} onNavigate={(to) => { visited.push(to); }} /></ToastProvider>,
    "pt-PT",
  );
  await settle();
  const { t } = await createI18n("pt-PT");
  return { ...view, t, visited, rows: () => allByRole(byRole(view.host, "list", t("bench.history")), "listitem").map((row) => row.textContent) };
}

void test("each version says who changed what, and the rule as it was", async () => {
  const view = await open([
    revision(1, { fields: ["name", "match"] }),
    revision(2, { fields: ["match", "novidade"], note: "Mais lojas" }),
    revision(3, { fields: ["priority"], note: "reorder", by: "gone" }),
  ]);
  const [newest, second, first] = view.rows();
  assert.match(newest ?? "", /^Versão 3 AtualAlguém, .*2099.*Mudou de lugar na ordem\./u);
  assert.match(second ?? "", /^Versão 2.*Rui Exemplo.*Mudou: Quando, novidade\. «Mais lojas»Quando descrição contém «LOJA 2»→ Saúde › FarmáciaRepor esta versão$/u);
  assert.match(first ?? "", /Regra criada\./u);
  assert.equal(allByRole(view.host, "button", `${view.t("bench.restore")}: ${view.t("bench.version", { version: 3 })}`).length, 0);
  view.unmount();
});

void test("a version comes back only after a question, and a taken name or place is explained", async () => {
  const sent: unknown[] = [];
  const view = await open([revision(1), revision(2)], {
    restore: (...given) => { sent.push(given); return Promise.resolve(sent.length === 1 ? refused(409, "conflict") : { ok: true }); },
  });
  await click(byRole(view.host, "button", `${view.t("bench.restore")}: ${view.t("bench.version", { version: 1 })}`));
  const dialog = byRole(view.host, "dialog", view.t("bench.restore_title", { version: 1 }));
  assert.deepEqual(sent, []);
  await click(byRole(dialog, "button", view.t("bench.restore")));
  await settle();
  assert.ok(byRole(dialog, "alert").textContent.includes(view.t("bench.version_taken")));
  await click(byRole(dialog, "button", view.t("bench.restore")));
  await settle();
  assert.deepEqual([sent, view.visited], [[["r1", 1], ["r1", 1]], ["/rules/r1"]]);
  view.unmount();
});

void test("a history that cannot be read offers another try", async () => {
  let reads = 0;
  const view = await open([], { revisions: () => { reads += 1; return Promise.resolve(reads === 1 ? refused(503, "database_unavailable") : { items: [revision(1)] }); } });
  assert.ok(textByTestId(view.host, "history-error").includes(view.t("errors:database_unavailable")));
  await click(byRole(view.host, "button", view.t("remote.retry")));
  await settle();
  assert.equal(view.rows().length, 1);
  view.unmount();
});
