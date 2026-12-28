import assert from "node:assert/strict";
import { test } from "node:test";

import { act } from "react";

import { refused } from "../../api/outcome.ts";
import type { ViewActions } from "../../api/views.ts";
import { readFilter } from "../../domain/filters.ts";
import { createI18n } from "../../i18n/index.ts";
import { views } from "../../test/lines.ts";
import { renderWithLocale } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, write } from "../../test/roles.ts";
import { ToastProvider } from "../kit/Toast.tsx";
import { Views } from "./Views.tsx";

const VIEW = { name: "Da Ana", page: "transactions", query: "scope=s2" };

async function settle(): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

async function open(over: Partial<ViewActions>, address = "?scope=s1&q=segredo") {
  const seen: string[] = [];
  const view = await renderWithLocale(
    <ToastProvider><Views actions={views(over)} filter={readFilter(address)} onNavigate={(path) => { seen.push(path); }} /></ToastProvider>,
    "pt-PT",
  );
  const i18n = await createI18n("pt-PT");
  const t = i18n.t.bind(i18n);
  await click(byRole(view.host, "button", t("txn.views")));
  await settle();
  return { ...view, seen, t };
}

void test("a view keeps the filters without the search text", async () => {
  const saved: string[] = [];
  const view = await open({
    save: (name, query) => {
      saved.push(`${name}|${query}`);
      return Promise.resolve({ rows: [{ ...VIEW, name, query }] });
    },
  });
  assert.ok(view.host.textContent.includes(view.t("txn.views_none")));
  assert.ok(view.host.textContent.includes(view.t("txn.view_no_search")));
  const save = byRole(view.host, "button", view.t("txn.view_save"));
  assert.equal(descriptionOf(save), view.t("txn.view_name_first"));
  await write(byRole(view.host, "textbox", view.t("txn.view_name")), " Conjunta ");
  await click(save);
  await settle();
  assert.deepEqual(saved, ["Conjunta|scope=s1"]);
  await click(byRole(view.host, "link", "Conjunta"));
  assert.deepEqual(view.seen, ["/transactions?scope=s1"]);
  assert.equal(allByRole(view.host, "dialog").length, 0);
  view.unmount();
});

void test("the name of the next view can be written while this one is saved", async () => {
  let answer: (views: { rows: (typeof VIEW)[] }) => void = () => undefined;
  const view = await open({ save: () => new Promise((resolve) => { answer = resolve; }) });
  const name = byRole(view.host, "textbox", view.t("txn.view_name")) as HTMLInputElement;
  await write(name, VIEW.name);
  await click(byRole(view.host, "button", view.t("txn.view_save")));
  await write(name, "Do Rui");
  await act(async () => { answer({ rows: [VIEW] }); await Promise.resolve(); });
  await settle();
  assert.equal(name.value, "Do Rui");
  view.unmount();
});

void test("a view is removed by its name, and a refusal stays in the dialog", async () => {
  const removed: string[] = [];
  const view = await open({
    list: () => Promise.resolve({ rows: [VIEW] }),
    save: () => Promise.resolve(refused(409, "view_name_taken")),
    remove: (name) => {
      removed.push(name);
      return Promise.resolve({ rows: [] });
    },
  });
  await write(byRole(view.host, "textbox", view.t("txn.view_name")), "Da Ana");
  await click(byRole(view.host, "button", view.t("txn.view_save")));
  await settle();
  assert.ok(view.host.textContent.includes(view.t("errors:view_name_taken")));
  await click(byRole(view.host, "button", view.t("txn.view_remove", { name: "Da Ana" })));
  await settle();
  assert.deepEqual(removed, ["Da Ana"]);
  assert.equal(allByRole(view.host, "link").length, 0);
  view.unmount();
});

void test("without a filter there is nothing to save", async () => {
  const view = await open({}, "");
  assert.equal(descriptionOf(byRole(view.host, "button", view.t("txn.view_save"))), view.t("txn.view_no_filters"));
  view.unmount();
});
