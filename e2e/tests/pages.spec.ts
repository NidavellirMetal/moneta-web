import { existsSync, readFileSync } from "node:fs";

import { ROUTES } from "../../src/app/routes.tsx";
import { accessible, expect, fits, settled, test } from "./browser.ts";
import { IDS } from "./people.ts";

/** Written by the setup. The list of tests is also read before it ran. */
const ids: Readonly<Record<string, string>> = existsSync(IDS) ? JSON.parse(readFileSync(IDS, "utf8")) as Record<string, string> : {};

/** The address of a route, with a real id. A route with no id in the setup fails here. */
function addressOf(path: string): string {
  if (!path.includes(":id")) {
    return path;
  }
  const id = ids[path];
  if (id === undefined) {
    throw new Error(`The setup makes no id for ${path}.`);
  }
  return path.replace(":id", id);
}

/** The demonstration has no card with cashback, and the engine then knows no programme. */
const REFUSED: Readonly<Record<string, string>> = { "/cashback": "404 /api/v1/reports/cashback" };

// Every page of the client, so a new route is checked without a change here.
for (const path of [...ROUTES.map((route) => route.path), "/no-such-page"]) {
  test.describe(path, () => {
    test.use({ refused: Object.hasOwn(REFUSED, path) ? [REFUSED[path] ?? ""] : [] });

    test("loads, fits, and is accessible", async ({ page }) => {
      await page.goto(addressOf(path));
      await expect(page.getByTestId("page-title")).toBeVisible();
      await settled(page);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page).toHaveTitle(/.+ · .+$/);
      await fits(page);
      await accessible(page);
    });
  });
}

test("the pages use the language of the person", async ({ page }) => {
  await page.goto("/dashboard");
  const english = test.info().project.name.endsWith("-en");
  await expect(page.locator("html")).toHaveAttribute("lang", english ? "en" : "pt-PT");
  await expect(page.getByTestId("page-title")).toHaveText(english ? "Dashboard" : "Painel");
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] }, refused: ["401 /api/v1/auth/me"] });

  test("the sign-in page fits and is accessible", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByTestId("login-username")).toBeVisible();
    await fits(page);
    await accessible(page);
  });
});
