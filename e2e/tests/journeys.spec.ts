import type { Page } from "@playwright/test";

import { accessible, expect, settled, signIn, test } from "./browser.ts";
import { STATE } from "./people.ts";

test.describe.configure({ mode: "serial" });

/** The waiting lines one at a time. Lines with a high confidence open as a table. */
async function openCards(page: Page): Promise<void> {
  await page.goto("/review");
  await settled(page);
  await page.getByRole("button", { name: "Cartões" }).click();
}

/** Invented lines. No title of this file is one the client knows, so the texts are told apart by a person. */
const STATEMENT = {
  name: "extrato-inventado.csv",
  mimeType: "text/csv",
  buffer: Buffer.from([
    "Conta inventada;;;;",
    "Dia;Dia valor;Loja;Referência do banco;Quantia",
    "05-01-2026;04-01-2026;SAPATARIA INVENTADA;referência sem interesse 0001;-1.084,60",
    "06-01-2026;06-01-2026;PAPELARIA INVENTADA;referência sem interesse 0002;-3,20",
    "07-01-2026;07-01-2026;REEMBOLSO INVENTADO;referência sem interesse 0003;12,00",
  ].join("\r\n")),
};

/** Choose the invented file and the account it belongs to. */
async function chooseStatement(page: Page): Promise<void> {
  await page.goto("/import");
  await settled(page);
  await page.locator("input[type='file']").setInputFiles(STATEMENT);
  await page.getByTestId("import-account").selectOption({ label: "Conta da casa" });
}

/** How many registered lines have this description. */
async function countInLedger(page: Page, line: string): Promise<number> {
  await page.goto(`/transactions?q=${encodeURIComponent(line)}`);
  await settled(page);
  return Number.parseInt(await page.getByTestId("txn-totals").innerText(), 10);
}

test.describe("a session", () => {
  test.use({ refused: ["401 /api/v1/auth/me", "401 /api/v1/transactions"] });

  test("an expired one signs in again on the same page, and signing out ends it", async ({ page, context }) => {
    await page.goto("/transactions?max=0");
    await signIn(page, "ada");
    await expect(page).toHaveTitle(/^Movimentos · /);
    const address = page.url();
    await settled(page);

    await context.clearCookies();
    await page.getByTestId("txn-search").fill("mercado azul");
    await page.getByTestId("txn-search").press("Enter");
    await expect(page.getByTestId("login-expired")).not.toBeEmpty();
    await accessible(page);
    await signIn(page, "ada");
    expect(page.url()).toBe(address);
    await expect(page.getByTestId("txn-table")).toContainText("MERCADO AZUL");

    await page.getByTestId("user-menu").click();
    await page.getByTestId("sign-out").click();
    await expect(page.getByTestId("login-username")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByTestId("login-username")).toBeVisible();
  });
});

test.describe("a session that ends under a dialog", () => {
  test.use({ storageState: STATE.ada, refused: ["401 /api/v1/accounts"] });

  test("the sign-in form can be used, and the dialog comes back with what was typed", async ({ page, context }) => {
    await page.goto("/accounts");
    await settled(page);
    await page.getByTestId("accounts-new").click();
    await page.getByTestId("account-name").fill("Conta por guardar");
    await page.getByTestId("account-bank").fill("Banco Teste");

    await context.clearCookies();
    await page.getByTestId("account-save").click();
    await expect(page.getByTestId("login-expired")).not.toBeEmpty();
    await expect(page.getByTestId("account")).toBeHidden();
    await expect(page.getByTestId("login-username")).toBeFocused();
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("login-username")).toBeFocused();
    await accessible(page);

    await signIn(page, "ada");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("account-name")).toHaveValue("Conta por guardar");
    await expect(page.getByTestId("account-bank")).toHaveValue("Banco Teste");
    await expect(dialog.locator(":focus")).toHaveCount(1);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: STATE.ada });

  test("the pages, back, forward, and the palette work from the keyboard", async ({ page }) => {
    await page.goto("/dashboard");
    await settled(page);
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("skip")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("page-title")).toBeFocused();

    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-query")).toBeFocused();
    await accessible(page);
    await page.keyboard.type("regras");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/rules$/);
    await expect(page.getByTestId("page-title")).toHaveText("Regras");

    await page.goBack();
    await expect(page.getByTestId("page-title")).toHaveText("Painel");
    await page.goForward();
    await expect(page.getByTestId("page-title")).toHaveText("Regras");
  });

  test("a waiting line is confirmed with Enter and is then in the ledger", async ({ page }) => {
    await openCards(page);
    const line = await page.getByTestId("review-description").innerText();
    const before = await countInLedger(page, line);

    await openCards(page);
    await expect(page.getByTestId("review-description")).toHaveText(line);
    const place = await page.getByTestId("review-place").innerText();
    await page.getByTestId("review-card").focus();
    // Enter does nothing until a person could read the card.
    await page.waitForTimeout(400);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("review-place")).not.toHaveText(place);
    await expect(page.getByTestId("review-card")).toBeFocused();

    expect(await countInLedger(page, line)).toBe(before + 1);
  });

  test("a note on a line is kept", async ({ page }) => {
    await page.goto("/transactions");
    await settled(page);
    await page.getByTestId("txn-table").getByRole("link").first().click();
    await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}/);
    await page.getByTestId("txn-notes").fill("Nota de teste");
    await page.getByTestId("txn-notes-save").click();
    await expect(page.getByTestId("txn-notes-save")).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("txn-notes")).toHaveValue("Nota de teste");
  });

  test("a CSV with columns of its own waits in Review, is reverted, and is imported again", async ({ page }) => {
    await chooseStatement(page);
    await page.getByTestId("import-map").click();
    const columns = page.getByTestId("import-mapping");
    const preview = page.getByTestId("import-preview");
    await expect(preview).toContainText("referência sem interesse 0001");
    await columns.getByLabel("Descrição").selectOption("Loja");
    await expect(preview).toContainText("SAPATARIA INVENTADA");
    await expect(preview).toContainText("-1.084,60 → -1084,60");
    await accessible(page);
    await columns.getByLabel("Nome do perfil").fill("Extrato inventado");
    await page.getByTestId("import-save-profile").click();

    await expect(page.getByTestId("import-counts")).toContainText("3 linhas");
    await accessible(page);
    await page.getByTestId("import-review").click();
    await expect(page).toHaveURL(/\/review\?batch=/);
    await settled(page);
    await expect(page.getByTestId("page-title")).toHaveText("Rever");
    await page.getByRole("link", { name: /^Para decidir/ }).click();
    await expect(page.getByText("INVENTAD", { exact: false }).first()).toBeVisible();

    await page.goto("/import/history");
    await page.getByRole("button", { name: `Anular ${STATEMENT.name}` }).click();
    await accessible(page);
    await page.getByTestId("import-revert-confirm").click();
    await expect(page.getByTestId("import-effects")).toContainText(STATEMENT.name);
    await expect(page.getByRole("row", { name: STATEMENT.name })).toContainText("Anulada");
    await page.goto("/transactions?q=INVENTADA");
    await expect(page.getByTestId("txn-no-result")).toBeVisible();

    // The profile of the account is chosen by itself.
    await chooseStatement(page);
    await expect(page.getByTestId("import-profile").locator("option:checked")).toHaveText("Extrato inventado");
    await page.getByTestId("import-upload").click();
    await expect(page.getByTestId("import-counts")).toContainText("3 linhas");
  });

  test("three cash expenses are registered one after the other from the keyboard", async ({ page }) => {
    await page.goto("/cash");
    await settled(page);
    const lines = page.getByTestId("cash-lines").getByRole("listitem");
    const before = await lines.count();
    const amount = page.getByTestId("cash-amount");
    await amount.focus();
    // The next expenses keep the category and the scope of the first one.
    await page.keyboard.type("4,20");
    await page.keyboard.press("Tab");
    await page.keyboard.type("CAFE TESTE A");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("cash-date")).toBeFocused();
    await page.keyboard.press("Enter");
    for (const [index, name] of ["CAFE TESTE B", "CAFE TESTE C"].entries()) {
      await expect(lines).toHaveCount(before + 1 + index);
      await expect(amount).toBeFocused();
      await expect(amount).toHaveValue("");
      await page.keyboard.type("1,50");
      await page.keyboard.press("Tab");
      await page.keyboard.type(name);
      await page.keyboard.press("Enter");
    }
    await expect(lines).toHaveCount(before + 3);
    await expect(page.getByTestId("cash-lines")).toContainText("CAFE TESTE C");
  });

  test("a debt that no line shows changes the transfer, and removing it changes it back", async ({ page }) => {
    await page.goto("/joint");
    await settled(page);
    const before = await page.getByTestId("joint-transfer").innerText();
    await page.getByTestId("joint-adjust").click();
    await page.getByTestId("joint-adjust-who").selectOption({ index: 1 });
    await page.getByTestId("joint-adjust-amount").fill("12,34");
    await page.getByTestId("joint-adjust-label").fill("Jantar de teste");
    await accessible(page);
    await page.getByTestId("joint-adjust-save").click();
    await expect(page.getByTestId("joint-adjustments")).toContainText("Jantar de teste");
    await expect(page.getByTestId("joint-transfer")).not.toHaveText(before);
    await expect(page.getByTestId("joint-terms")).toContainText("12,34");

    await page.getByRole("button", { name: "Remover o acerto Jantar de teste" }).click();
    await page.getByTestId("joint-removing").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByTestId("joint-adjustments")).toBeHidden();
    await expect(page.getByTestId("joint-transfer")).toHaveText(before);
  });

  test("a trend is chosen by name, and a typed merchant stays out of the address", async ({ page }) => {
    await page.goto("/reports/annual");
    await settled(page);
    await page.getByTestId("reports-tabs").getByRole("link", { name: "Tendências" }).click();
    await page.getByTestId("reports-key").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Três anos" }).click();
    await expect(page.getByTestId("reports-trend-totals")).toBeVisible();
    await accessible(page);

    await page.getByTestId("reports-dimension").selectOption("merchant");
    await page.getByTestId("reports-key").fill("mercado azul");
    await page.getByTestId("reports-key").press("Enter");
    await expect(page.getByTestId("reports-trend-totals")).toBeVisible();
    expect(page.url()).not.toContain("mercado");
    await page.reload();
    await expect(page.getByTestId("reports-key")).toHaveValue("mercado azul");
  });

  test("the debit of a card statement is taken away and chosen again", async ({ page }) => {
    await page.goto("/statements");
    await settled(page);
    await page.getByTestId("statements-list").getByRole("link").last().click();
    const debit = page.getByTestId("statement-debit");
    const paid = await debit.getByRole("link").innerText();
    await page.getByTestId("statement-debit-remove").click();
    await page.getByTestId("statement-debit-removing").getByRole("button", { name: "Retirar o débito" }).click();
    await expect(debit.getByRole("link")).toHaveCount(0);
    await expect(page.getByTestId("statement-facts")).toContainText("Falta o débito");

    await page.getByTestId("statement-debit-choose").click();
    const form = page.getByTestId("statement-debit-form");
    await form.getByRole("radio").first().check();
    await accessible(page);
    await page.getByTestId("statement-debit-save").click();
    await expect(debit.getByRole("link")).toHaveText(paid);
    await expect(page.getByTestId("statement-facts")).not.toContainText("Falta o débito");
  });

  test("a rule is written, moved with the keyboard, applied to registered lines, and taken back", async ({ page }) => {
    const name = "Regra inventada";
    await page.goto("/rules/new");
    await settled(page);
    await page.getByLabel("Valor").fill("LOJA DE ROUPA");
    await page.getByLabel("Categoria", { exact: true }).selectOption({ label: "Várias" });
    await page.getByLabel("Âmbito", { exact: true }).selectOption({ label: "Ada" });
    await page.getByTestId("editor-name").fill(name);
    await expect(page.getByTestId("editor-summary")).toContainText("Quando descrição contém «LOJA DE ROUPA» → Ada › Várias");
    await page.getByTestId("editor-save").click();
    await expect(page).toHaveURL(/\/rules\/[0-9a-f-]{36}$/);

    await page.goto("/rules");
    await settled(page);
    const rows = page.getByTestId("rules-table").locator("tbody tr");
    const before = await rows.count();
    await expect(rows.last()).toContainText(name);
    const link = page.getByRole("link", { name, exact: true });
    await link.focus();
    await page.keyboard.press("Alt+ArrowUp");
    await expect(rows.nth(before - 2)).toContainText(name);
    await expect(link).toBeFocused();
    await page.getByRole("button", { name: "Guardar ordem" }).click();
    await expect(page.getByTestId("rules-order")).toHaveCount(0);
    await page.reload();
    await expect(rows.nth(before - 2)).toContainText(name);
    await page.emulateMedia({ forcedColors: "active" });
    await accessible(page);
    await page.emulateMedia({ forcedColors: "none" });

    await page.getByRole("button", { name: `Ações de ${name}` }).click();
    await page.getByRole("button", { name: "Aplicar a movimentos" }).click();
    await page.getByTestId("run-from").fill("2000-01-01");
    await page.getByTestId("run-to").fill("2099-12-31");
    await page.getByTestId("run-manual").check();
    await page.getByTestId("run-preview").click();
    await expect(page).toHaveURL(/\/rules\/runs\//);
    await settled(page);
    await accessible(page);
    await page.getByTestId("run-scopes").getByRole("checkbox").first().check();
    const ask = await page.getByText(/^Escreva \d+ para confirmar$/).innerText();
    await page.getByTestId("run-typed").fill(ask.replace(/\D/g, ""));
    await page.getByTestId("run-apply").click();
    await page.getByTestId("run-attest").getByRole("button", { name: "Aplicar" }).click();
    await expect(page.getByTestId("run-facts")).toContainText("Aplicada");
    await page.getByTestId("run-undo").click();
    await page.getByRole("dialog").getByRole("button", { name: "Anular" }).click();
    await expect(page.getByTestId("run-facts")).toContainText("Anulada");
  });

  test("an account gets its default scope, and a share is kept only when it adds up to 100", async ({ page }) => {
    await page.goto("/accounts");
    await settled(page);
    await page.getByTestId("accounts-new").click();
    await page.getByTestId("account-name").fill("Conta de teste");
    await page.getByTestId("account-bank").fill("Banco Teste");
    await page.getByTestId("account-scope").selectOption("");
    await accessible(page);
    await page.getByTestId("account-save").click();
    await expect(page.getByTestId("accounts-blocked")).toContainText("Conta de teste");
    await page.getByRole("button", { name: "Editar Conta de teste" }).click();
    await page.getByTestId("account-scope").selectOption({ index: 1 });
    await page.getByTestId("account-save").click();
    await expect(page.getByTestId("accounts-blocked")).toBeHidden();

    await page.getByTestId("accounts-tabs").getByRole("link", { name: "Âmbitos e partilha" }).click();
    await expect(page.getByTestId("shares-history")).toBeVisible();
    const history = page.getByTestId("shares-history").getByRole("listitem");
    const before = await history.count();
    await page.getByTestId("shares-day").fill("2030-01-01");
    await page.getByTestId("shares-percent").first().fill("60");
    await page.getByTestId("shares-save").click();
    await expect(page.getByTestId("shares-sum")).toContainText("Tem de somar 100");
    await expect(history).toHaveCount(before);
    await page.getByTestId("shares-percent").last().fill("40");
    await page.getByTestId("shares-save").click();
    await expect(history).toHaveCount(before + 1);
    await accessible(page);
  });

  test("a subcategory is added and merged into another", async ({ page }) => {
    await page.goto("/categories");
    await settled(page);
    const category = page.getByTestId("tax-list").locator("> li").first();
    await category.locator("summary").click();
    for (const name of ["Subteste A", "Subteste B"]) {
      await category.getByRole("button", { name: /^Nova subcategoria/ }).click();
      await page.getByTestId("label-pt").fill(name);
      await page.getByTestId("subcategory-save").click();
      await expect(page.getByRole("button", { name: `Editar ${name}` })).toBeVisible();
    }
    await accessible(page);
    await page.getByRole("button", { name: "Juntar Subteste A a outra" }).click();
    await page.getByTestId("tax-merge-into").selectOption({ label: "Subteste B" });
    await expect(page.getByTestId("tax-merge-count")).toContainText("0 movimentos passam de «Subteste A»");
    await accessible(page);
    await page.getByTestId("tax-merging").getByRole("button", { name: "Juntar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Editar Subteste A" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Editar Subteste B" })).toBeVisible();
  });

  test("a reference income is added, removed, and put back", async ({ page }) => {
    await page.goto("/settings/inputs");
    await settled(page);
    await page.getByTestId("incomes-new").click();
    await page.getByTestId("income-label").fill("Rendimento de teste");
    await page.getByTestId("income-amount").fill("1.234,50");
    await page.getByTestId("income-day").fill("2001-02-03");
    await accessible(page);
    await page.getByTestId("income-save").click();
    const line = page.getByTestId("incomes-list").getByText("Rendimento de teste");
    await expect(line).toBeVisible();
    await page.getByRole("button", { name: "Remover Rendimento de teste" }).click();
    await expect(line).toHaveCount(0);
    await page.getByRole("button", { name: "Anular" }).click();
    await expect(line).toBeVisible();
  });

  test("a new password that is typed two ways is not sent", async ({ page }) => {
    await page.goto("/settings/profile");
    await settled(page);
    await page.getByTestId("password-current").fill("não é esta");
    await page.getByTestId("password-new").fill("uma frase inventada");
    await page.getByTestId("password-again").fill("uma frase diferente");
    await page.getByTestId("password-save").click();
    await expect(page.getByTestId("password-again")).toBeFocused();
    await accessible(page);
  });
});
