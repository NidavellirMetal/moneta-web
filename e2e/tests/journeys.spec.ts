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
});
