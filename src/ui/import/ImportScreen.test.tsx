import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { act, createElement } from "react";

import type { ImportActions } from "../../api/imports.ts";
import { refused } from "../../api/outcome.ts";
import { ACCOUNTS, importActionsOf, importRow } from "../../test/imports.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, resize, write } from "../../test/roles.ts";
import { ImportScreen } from "./ImportScreen.tsx";

const csv = new File(["Data;Texto\n"], "extrato.csv");
const pdf = new File(["%PDF"], "extrato.pdf");

async function settle(): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

async function shown(change: Partial<ImportActions> = {}, path = "/import", went: string[] = []) {
  const view = await renderWithLocale(createElement(ImportScreen, { path, actions: importActionsOf(change), onNavigate: (to: string) => { went.push(to); } }), "en");
  await settle();
  return view;
}

/** Choose files with the native input. */
async function choose(host: ParentNode, ...files: readonly File[]): Promise<void> {
  const [input] = [...host.querySelectorAll("input")].filter((item) => item.type === "file");
  assert.ok(input !== undefined);
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();
  });
}

async function drop(host: ParentNode, kind: string, files: readonly File[]): Promise<Event> {
  const event = Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { dataTransfer: { files } });
  await act(async () => {
    host.querySelector("[data-testid='import-file-drop']")?.dispatchEvent(event);
    await Promise.resolve();
  });
  return event;
}

async function send(host: ParentNode): Promise<void> {
  await click(byRole(host, "button", "Send"));
  await settle();
}

void test("the page waits for the accounts, says when there is none, and reads again", async () => {
  let reads = 0;
  const view = await shown({ catalog: () => Promise.resolve(reads++ === 0 ? refused(503, "busy") : { accounts: [], profiles: [] }) });
  assert.match(textByTestId(view.host, "import-error"), /accounts/u);
  await click(byRole(view.host, "button", "Try again"));
  await settle();
  assert.equal(textByTestId(view.host, "import-no-account"), "Create an account first.");
  view.unmount();
});

void test("the page says what is missing before it sends a file", async () => {
  const sent: unknown[] = [];
  const view = await shown({ upload: (...given) => { sent.push(given); return Promise.resolve(refused(409, "conflict")); } });
  const button = byRole(view.host, "button", "Send");
  assert.equal(descriptionOf(button), "Choose a file.");
  await choose(view.host, pdf);
  assert.match(textByTestId(view.host, "import-file-chosen"), /extrato\.pdf · 1 KB/u);
  assert.equal(descriptionOf(button), "Choose the account of the file.");
  await write(byRole(view.host, "combobox", "Account"), "a2");
  assert.match(descriptionOf(button), /Conta Ana has no default scope/u);
  await send(view.host);
  assert.deepEqual(sent, []);
  await write(byRole(view.host, "combobox", "Account"), "a1");
  await send(view.host);
  assert.deepEqual(sent, [["a1", pdf, null]]);
  view.unmount();
});

void test("a file can be dropped, and one of another kind, a large one, or two are refused with a reason", async () => {
  const view = await shown();
  const place = () => view.host.querySelector("[data-testid='import-file-drop']")?.className;
  await drop(view.host, "dragover", []);
  assert.equal(place(), "drop drop-over");
  await drop(view.host, "dragleave", []);
  assert.equal(place(), "drop");
  const event = await drop(view.host, "drop", [csv]);
  assert.equal(event.defaultPrevented, true);
  assert.match(textByTestId(view.host, "import-file-chosen"), /extrato\.csv/u);
  const error = () => descriptionOf(view.host.querySelector("input[type='file']") ?? view.host);
  await choose(view.host, new File(["x"], "notas.txt"));
  assert.match(error(), /not accepted/u);
  assert.equal(textByTestId(view.host, "import-file-chosen"), "");
  await choose(view.host, csv, pdf);
  assert.match(error(), /one file at a time/u);
  await choose(view.host, new File([new Uint8Array(10 * 1024 * 1024 + 1)], "grande.csv"));
  assert.match(error(), /more than 10 MB/u);
  await choose(view.host, csv);
  await click(byRole(view.host, "button", "Remove extrato.csv"));
  assert.equal(textByTestId(view.host, "import-file-chosen"), "");
  assert.equal((document.activeElement as HTMLInputElement | null)?.type, "file");
  view.unmount();
});

void test("a file that misses the place does not replace the page", async () => {
  const view = await shown();
  const stray = () => {
    const event = new window.Event("drop", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(stray(), true);
  act(() => { view.unmount(); });
  assert.equal(stray(), false);
});

void test("the upload says that it sends, then that the engine reads, and locks the choices", async (context: TestContext) => {
  let release: (value: ReturnType<typeof refused>) => void = () => undefined;
  const view = await shown({ catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }), upload: () => new Promise((done) => { release = done; }) });
  await choose(view.host, pdf);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  await send(view.host);
  const stage = () => textByTestId(view.host, "import-stage");
  assert.equal(stage(), "Sending…");
  assert.equal(view.host.querySelector("fieldset")?.disabled, true);
  await act(async () => {
    context.mock.timers.tick(1000);
    await Promise.resolve();
  });
  assert.equal(stage(), "Reading the file…");
  await act(async () => {
    release(refused(422, "bad_date"));
    await Promise.resolve();
  });
  await settle();
  assert.equal(stage(), "");
  assert.match(textByTestId(view.host, "import-failure"), /date/u);
  assert.match(textByTestId(view.host, "import-file-chosen"), /extrato\.pdf/u);
  view.unmount();
});

void test("a busy upload waits for Retry-After, offers Retry, and does not repeat itself", async (context: TestContext) => {
  let uploads = 0;
  const view = await shown({
    catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }),
    upload: () => {
      uploads += 1;
      return Promise.resolve({ ...refused(503, "busy"), retryAfter: 10 });
    },
  });
  await choose(view.host, pdf);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  await send(view.host);
  assert.match(textByTestId(view.host, "import-failure"), /10 s/u);
  const retry = byRole(view.host, "button", "Try again");
  await click(retry);
  assert.equal(uploads, 1);
  await act(async () => {
    context.mock.timers.tick(10_000);
    await Promise.resolve();
  });
  assert.equal(uploads, 1);
  await click(retry);
  await settle();
  assert.equal(uploads, 2);
  view.unmount();
});

void test("a file that was imported before leads to the earlier import", async () => {
  const went: string[] = [];
  let pending = 3;
  const view = await shown({
    catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }),
    upload: () => Promise.resolve(refused(409, "already_imported", { errors: [{ pointer: "/batch_id", code: "already_imported", message: "b9" }] })),
    read: (id) => Promise.resolve(importRow({ id, fileName: "novembro.csv", pending })),
  }, "/import", went);
  await choose(view.host, pdf);
  await send(view.host);
  assert.match(textByTestId(view.host, "import-earlier"), /novembro\.csv, Conta Casa/u);
  await click(byRole(view.host, "link", "Continue"));
  pending = 0;
  await choose(view.host, csv);
  assert.equal(textByTestId(view.host, "import-earlier"), "");
  await send(view.host);
  await click(byRole(view.host, "link", "See the history"));
  assert.deepEqual(went, ["/review?batch=b9", "/import/history"]);
  view.unmount();
});

void test("the received file shows its days, its counts, its balance, and the way to Review", async () => {
  const view = await shown({ catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }) });
  await choose(view.host, pdf);
  await send(view.host);
  assert.equal(document.activeElement?.getAttribute("data-testid"), "import-received");
  byRole(view.host, "heading", "3. Received: extrato.pdf");
  assert.equal(textByTestId(view.host, "import-counts"), "Nov 1, 2026 to Nov 30, 2026 · 250 lines · 7 duplicates · 1 possible duplicate");
  assert.equal(textByTestId(view.host, "import-balance"), "Balance agrees");
  assert.deepEqual(allByRole(view.host, "listitem").map((item) => item.textContent), ["High confidence 10", "Medium confidence 3"]);
  assert.equal(byRole(view.host, "link", "Review 13 lines").getAttribute("href"), "/review?batch=b1");
  await click(byRole(view.host, "button", "Import another file"));
  assert.equal(textByTestId(view.host, "import-file-chosen"), "");
  view.unmount();
});

void test("a balance that does not agree names the rows, and a file with nothing new says so", async () => {
  const rows = Array.from({ length: 12 }, (_, index) => index + 2);
  const view = await shown({
    catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }),
    upload: () => Promise.resolve({ id: "b1", pending: 0, skipped: 4, possibleDuplicates: 0 }),
    read: () => Promise.resolve(importRow({ pending: 0, skipped: 4, lines: 4, possibleDuplicates: 0, from: "", to: "", balance: { count: 12, rows } })),
  });
  await choose(view.host, pdf);
  await send(view.host);
  assert.equal(textByTestId(view.host, "import-counts"), "4 lines · 4 duplicates");
  assert.match(textByTestId(view.host, "import-balance"), /12 rows of the file with the statement: 2, 3, .*, 11…\./u);
  assert.equal(allByRole(view.host, "link").some((link) => link.textContent.startsWith("Review")), false);
  assert.ok(view.host.textContent.includes("No line waits for you."));
  view.unmount();
});

void test("the page asks for the proposals until they are ready, and a failed read keeps the counts", async (context: TestContext) => {
  const answers = [refused(500, "internal_error"), importRow({ refreshing: true, balance: null }), importRow({ balance: null })];
  let reads = 0;
  const view = await shown({
    catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }),
    read: () => Promise.resolve(answers[reads++] ?? importRow()),
  });
  await choose(view.host, pdf);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  await send(view.host);
  assert.equal(textByTestId(view.host, "import-counts"), "7 duplicates · 1 possible duplicate");
  await click(byRole(view.host, "button", "Try again"));
  await settle();
  assert.equal(textByTestId(view.host, "import-refresh"), "Working out proposals…");
  assert.equal(textByTestId(view.host, "import-balance"), "");
  await act(async () => {
    context.mock.timers.tick(2000);
    await Promise.resolve();
  });
  await settle();
  assert.equal(textByTestId(view.host, "import-refresh"), "");
  assert.equal(reads, 3);
  view.unmount();
});

void test("the page stops asking after a minute, and the person can ask", async (context: TestContext) => {
  let reads = 0;
  const view = await shown({
    catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles: [] }),
    read: () => {
      reads += 1;
      return Promise.resolve(importRow({ refreshing: reads < 31 }));
    },
  });
  await choose(view.host, pdf);
  context.mock.timers.enable({ apis: ["setTimeout"] });
  await send(view.host);
  for (let turn = 0; turn < 40; turn += 1) {
    await act(async () => {
      context.mock.timers.tick(2000);
      await Promise.resolve();
    });
  }
  assert.equal(reads, 30);
  assert.match(textByTestId(view.host, "import-refresh"), /longer than usual/u);
  await click(byRole(view.host, "button", "Look again"));
  await settle();
  assert.equal(textByTestId(view.host, "import-refresh"), "");
  view.unmount();
});

void test("the tabs lead to the history, which a phone shows as a list", async () => {
  const went: string[] = [];
  const view = await shown({}, "/import", went);
  await click(byRole(view.host, "link", "History"));
  assert.deepEqual(went, ["/import/history"]);
  view.unmount();
  await resize(320);
  const phone = await shown({}, "/import/history");
  assert.ok(phone.host.querySelector("table") === null);
  assert.match(byRole(phone.host, "group", "History").textContent, /extrato\.csv.*13 to confirm.*Conta Casa.*250 lines/u);
  phone.unmount();
  await resize(1024);
});
