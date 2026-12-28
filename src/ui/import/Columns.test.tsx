import assert from "node:assert/strict";
import { test } from "node:test";

import { act, createElement } from "react";

import type { ImportActions, ProfileDraft } from "../../api/imports.ts";
import { refused } from "../../api/outcome.ts";
import type { CsvOptions } from "../../domain/csvOptions.ts";
import type { Profile } from "../../domain/importRead.ts";
import { ACCOUNTS, importActionsOf } from "../../test/imports.ts";
import { renderWithLocale, textByTestId } from "../../test/render.tsx";
import { allByRole, byRole, click, descriptionOf, resize, write } from "../../test/roles.ts";
import { ImportScreen } from "./ImportScreen.tsx";

const TEXT = [
  "Conta inventada;;;;",
  "Data;Data Valor;Movimento;Valor;Saldo",
  "28-11-2026;27-11-2026;LOJA TESTE;-1.084,60;100,00",
  "29-11-2026;29-11-2026;CAFE MODELO;-3,20;96,80",
].join("\n");
const csv = new File([TEXT], "extrato.csv");
const pdf = new File(["%PDF"], "extrato.pdf");

const OPTIONS: CsvOptions = {
  delimiter: ";",
  encoding: "utf-8",
  skip_rows: 1,
  header_row: true,
  columns: { booking_date: "Data", value_date: "Data Valor", description: "Movimento", amount: "Valor", balance: "Saldo" },
  date_format: "%d-%m-%Y",
  decimal_separator: ",",
  thousands_separator: ".",
  amount_sign: "as_is",
  default_currency: "EUR",
};
const STORED: Profile = { id: "p1", code: "conta_casa", name: "Conta Casa", parser: "generic_csv", accountId: "a1", options: OPTIONS };
const OLD: Profile = { ...STORED, id: "p2", code: "antigo", name: "Antigo", options: null };

async function settle(): Promise<void> {
  for (let turn = 0; turn < 6; turn += 1) {
    await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
  }
}

async function shown(change: Partial<ImportActions> = {}, profiles: readonly Profile[] = [], path = "/import") {
  const actions = importActionsOf({ catalog: () => Promise.resolve({ accounts: ACCOUNTS.slice(0, 1), profiles }), ...change });
  const view = await renderWithLocale(createElement(ImportScreen, { path, actions, onNavigate: () => undefined }), "en");
  await settle();
  return view;
}

async function choose(host: ParentNode, file: File): Promise<void> {
  const input = host.querySelector("input[type='file']");
  assert.ok(input !== null);
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();
  });
}

async function configure(host: ParentNode): Promise<void> {
  await click(byRole(host, "button", "Set up the columns"));
  await settle();
}

const rowsOf = (host: ParentNode) => allByRole(host, "row").map((row) => [...row.children].map((cell) => cell.textContent));

void test("the columns of a CSV are proposed with a preview, saved as a profile, and the file is sent with it", async () => {
  const [saved, sent]: [unknown[], unknown[]] = [[], []];
  const view = await shown({
    saveProfile: (draft, id) => {
      saved.push([draft, id]);
      return Promise.resolve({ ...STORED, id: "p7" });
    },
    upload: (...given) => {
      sent.push(given);
      return Promise.resolve(refused(422, "profile_mismatch"));
    },
  });
  await choose(view.host, pdf);
  assert.deepEqual(allByRole(view.host, "button", "Set up the columns"), []);
  await choose(view.host, csv);
  await configure(view.host);
  assert.equal(document.activeElement?.getAttribute("data-testid"), "import-columns");
  assert.deepEqual(allByRole(view.host, "button", "Send"), []);
  assert.equal(view.host.querySelector("fieldset")?.disabled, true);
  assert.deepEqual(rowsOf(view.host).slice(0, 2), [
    ["Row", "Transaction date", "Value date", "Description", "Amount", "Balance"],
    ["3", "28-11-2026 → Nov 28, 2026", "27-11-2026 → Nov 27, 2026", "LOJA TESTE", "-1.084,60 → -€1,084.60", "100,00 → €100.00"],
  ]);
  assert.equal(textByTestId(view.host, "import-preview-state"), "The first lines, read in your browser.");
  await click(byRole(view.host, "button", "Save the profile and send"));
  await settle();
  const draft: ProfileDraft = { code: "conta_casa", name: "Conta Casa", parser: "generic_csv", options: OPTIONS, account_id: "a1" };
  assert.deepEqual(saved, [[draft, null]]);
  assert.deepEqual(sent, [["a1", csv, "p7"]]);
  assert.equal((byRole(view.host, "combobox", "Profile") as HTMLSelectElement).value, "p7");
  assert.ok(document.activeElement === byRole(view.host, "button", "Set up the columns"));
  assert.match(textByTestId(view.host, "import-configure-hint"), /Say how to read the columns/u);
  view.unmount();
});

void test("the form names what is missing, and a refusal keeps the choices", async () => {
  let writes = 0;
  const view = await shown({ saveProfile: () => { writes += 1; return Promise.resolve(refused(409, "conflict")); } });
  await choose(view.host, csv);
  await configure(view.host);
  const save = byRole(view.host, "button", "Save the profile and send");
  await write(byRole(view.host, "combobox", "Amount"), "");
  assert.equal(descriptionOf(save), "Still to choose: Amount.");
  assert.match(textByTestId(view.host, "import-preview-state"), /no line can be read/u);
  await click(save);
  await click(byRole(view.host, "radio", "Debit and credit"));
  assert.equal(descriptionOf(save), "Still to choose: Debit.");
  await write(byRole(view.host, "combobox", "Debit"), "Valor");
  await write(byRole(view.host, "combobox", "Credit"), "Saldo");
  await click(byRole(view.host, "radio", "One column"));
  await write(byRole(view.host, "combobox", "Amount"), "Valor");
  await write(byRole(view.host, "textbox", "Name of the profile"), " ");
  assert.equal(descriptionOf(save), "Give the profile a name.");
  await write(byRole(view.host, "textbox", "Name of the profile"), "Minha conta");
  await write(byRole(view.host, "textbox", "Currency of the account"), "e");
  assert.equal(descriptionOf(save), "Still to choose: Currency of the account.");
  await write(byRole(view.host, "textbox", "Currency of the account"), "usd");
  assert.equal(writes, 0);
  await click(save);
  await settle();
  assert.equal(writes, 1);
  assert.notEqual(textByTestId(view.host, "import-profile-failure"), "");
  assert.equal((byRole(view.host, "textbox", "Currency of the account") as HTMLInputElement).value, "USD");
  await click(byRole(view.host, "button", "Cancel"));
  assert.ok(document.activeElement === byRole(view.host, "button", "Set up the columns"));
  view.unmount();
});

void test("another way to cut or to read the file changes the preview, which marks each cell in words", async () => {
  const saved: ProfileDraft[] = [];
  const view = await shown({ saveProfile: (draft) => { saved.push(draft); return Promise.resolve(refused(503, "busy")); } }, [STORED]);
  await choose(view.host, csv);
  await configure(view.host);
  const pick = (name: string, value: string) => write(byRole(view.host, "combobox", name), value);
  await pick("Date format", "%Y-%m-%d");
  assert.match(textByTestId(view.host, "import-preview-state"), /2 of 2 lines cannot be read\. The server refuses/u);
  assert.ok(rowsOf(view.host).at(1)?.includes("28-11-2026 · date not readable"));
  await pick("Date format", "%d-%m-%Y");
  await pick("Decimal", ".");
  const thousands = byRole(view.host, "combobox", "Thousands") as HTMLSelectElement;
  assert.deepEqual([...thousands.options].map((option) => option.value), ["", ",", " "]);
  assert.equal(thousands.value, ",");
  assert.ok(rowsOf(view.host).at(1)?.includes("-1.084,60 · amount not readable"));
  await pick("Decimal", ",");
  await pick("Thousands", ".");
  await pick("Sign", "invert");
  assert.ok(rowsOf(view.host).at(1)?.includes("-1.084,60 → €1,084.60"));
  await write(byRole(view.host, "textbox", "Currency of the account"), "USD");
  assert.ok(rowsOf(view.host).at(1)?.includes("-1.084,60 → 1,084.60\u00a0USD"));
  await write(byRole(view.host, "spinbutton", "Rows to skip"), "900");
  assert.equal((byRole(view.host, "spinbutton", "Rows to skip") as HTMLInputElement).value, "50");
  await write(byRole(view.host, "spinbutton", "Rows to skip"), "2");
  await click(byRole(view.host, "checkbox", "Has a title row"));
  assert.equal(rowsOf(view.host).length, 3);
  assert.equal((byRole(view.host, "combobox", "Description") as HTMLSelectElement).value, "2");
  await pick("Encoding", "cp1252");
  await pick("Separator", ",");
  assert.match(textByTestId(view.host, "import-preview-state"), /no line can be read/u);
  await pick("Separator", ";");
  await pick("Use for", "");
  await click(byRole(view.host, "button", "Save the profile and send"));
  assert.deepEqual(saved.map((draft) => [draft.code, draft.account_id, draft.options.encoding, draft.options.header_row, draft.options.amount_sign]), [["conta_casa", null, "cp1252", false, "invert"]]);
  view.unmount();
});

void test("a profile of an older release is not sent until its columns are set up again", async () => {
  const saved: unknown[] = [];
  const view = await shown({ saveProfile: (draft, id) => { saved.push([id, draft.code]); return Promise.resolve({ ...OLD, options: OPTIONS }); } }, [OLD]);
  await choose(view.host, csv);
  await write(byRole(view.host, "combobox", "Profile"), "p2");
  assert.ok([...view.host.querySelectorAll("option")].some((option) => option.textContent === "Antigo (old)"));
  assert.match(descriptionOf(byRole(view.host, "button", "Send")), /old version/u);
  await configure(view.host);
  await click(byRole(view.host, "button", "Save the profile and send"));
  await settle();
  assert.deepEqual(saved, [["p2", "antigo"]]);
  assert.equal(document.activeElement?.getAttribute("data-testid"), "import-received");
  view.unmount();
});

void test("a profile that reads nothing of the file stays, and the file gets a new one", async () => {
  const saved: unknown[] = [];
  const view = await shown({ saveProfile: (draft, id) => { saved.push([id, draft.code, draft.options.columns.amount]); return Promise.resolve(refused(503, "busy")); } }, [{ ...STORED, options: { ...OPTIONS, columns: { ...OPTIONS.columns, amount: "Montante" } } }]);
  await choose(view.host, csv);
  await configure(view.host);
  await click(byRole(view.host, "button", "Save the profile and send"));
  await settle();
  assert.deepEqual(saved, [[null, "conta_casa_2", "Valor"]]);
  view.unmount();
});

void test("a file that the browser can no longer read says so", async () => {
  const view = await shown();
  const gone = new File([TEXT], "extrato.csv");
  gone.slice = () => { throw new Error("gone"); };
  await choose(view.host, gone);
  await configure(view.host);
  assert.match(textByTestId(view.host, "import-columns-error"), /Choose it again/u);
  view.unmount();
});

void test("the preview is a list on a phone", async () => {
  await resize(320);
  const view = await shown();
  await choose(view.host, csv);
  await configure(view.host);
  assert.ok(view.host.querySelector("table") === null);
  assert.match(byRole(view.host, "group", "Preview").textContent, /LOJA TESTE.*-1\.084,60 → -€1,084\.60.*28-11-2026 → Nov 28, 2026/u);
  view.unmount();
  await resize(1024);
});

void test("the saved profiles are listed, edited without a file, and deleted after a question", async () => {
  const [saved, removed]: [ProfileDraft[], string[]] = [[], []];
  let busy = true;
  const view = await shown({
    saveProfile: (draft) => { saved.push(draft); return Promise.resolve({ ...STORED, name: draft.name, options: draft.options, accountId: null }); },
    removeProfile: (id) => {
      removed.push(id);
      const answer = busy ? refused(503, "busy") : { ok: true } as const;
      busy = false;
      return Promise.resolve(answer);
    },
  }, [STORED, OLD, { ...OLD, id: "p3", name: "Banco", parser: "bank_pdf", accountId: null }], "/import/profiles");
  const list = () => allByRole(view.host, "listitem").map((item) => item.querySelector(".lines-main")?.textContent);
  assert.deepEqual(list(), ["Conta CasaConta Casa", "AntigoConta Casa Old", "BancoEvery account"]);
  assert.deepEqual(allByRole(view.host, "button", "Edit Banco"), []);
  await click(byRole(view.host, "button", "Edit Conta Casa"));
  await settle();
  assert.deepEqual(allByRole(view.host, "group", "Preview"), []);
  await write(byRole(view.host, "textbox", "Description"), "Texto");
  await write(byRole(view.host, "textbox", "Name of the profile"), "Casa");
  await click(byRole(view.host, "button", "Save the profile"));
  await settle();
  assert.deepEqual(saved.map((draft) => [draft.code, draft.name, draft.options.columns.description]), [["conta_casa", "Casa", "Texto"]]);
  assert.equal(list()[0], "CasaEvery account");
  assert.ok(document.activeElement === byRole(view.host, "group", "Profiles"));
  for (const name of ["Casa", "Antigo", "Banco"]) {
    await click(byRole(view.host, "button", `Delete ${name}`));
    await click(byRole(view.host, "button", "Delete the profile"));
    await settle();
    if (name === "Casa") {
      assert.equal(removed.length, 1);
      await click(byRole(view.host, "button", "Delete the profile"));
      await settle();
    }
  }
  assert.deepEqual(removed, ["p1", "p1", "p2", "p3"]);
  assert.match(textByTestId(view.host, "import-profiles-empty"), /No profiles/u);
  assert.ok(document.activeElement === byRole(view.host, "group", "Profiles"));
  view.unmount();
});
