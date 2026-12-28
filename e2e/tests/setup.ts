import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { Page } from "@playwright/test";

import { expect, signIn, test } from "./browser.ts";
import { IDS, STATE } from "./people.ts";

test.use({ refused: ["401 /api/v1/auth/me"] });

/** Call the engine as the signed-in page does. */
async function call(page: Page, method: string, path: string, body?: unknown): Promise<unknown> {
  return page.evaluate(async (request) => {
    const token = /__Host-moneta_csrf=([^;]*)/.exec(document.cookie)?.[1] ?? "";
    const response = await fetch(request.path, {
      method: request.method,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(token) },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
    });
    const answer: unknown = await response.json();
    if (!response.ok) {
      throw new Error(`${request.path}: ${JSON.stringify(answer)}`);
    }
    return answer;
  }, { method, path, body });
}

interface Item {
  readonly id: string;
  readonly kind?: string;
}

/** The id of the first item of a list that fits. The engine sorts some lists by a random id. */
async function first(page: Page, path: string, fits: (item: Item) => boolean = () => true): Promise<string> {
  const { items } = await call(page, "GET", path) as { items: readonly Item[] };
  const id = items.find(fits)?.id;
  if (id === undefined) {
    throw new Error(`${path} has no such item`);
  }
  return id;
}

test("Ada signs in, and the paths with an id get one", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "ada");
  const { items: categories } = await call(page, "GET", "/api/v1/categories") as { items: readonly { code: string }[] };
  const label = { scope_code: "joint", category_code: categories[0]?.code };
  const template = { name: "Metade", parts: [{ part: "percent", bp: 5000, ...label }, { part: "remainder", ...label, scope_code: "ada" }] };
  const run = { kind: "ruleset", filter: { from: "2000-01-01", to: new Date().toISOString().slice(0, 10) } };
  const ids = {
    "/transactions/:id": await first(page, "/api/v1/transactions"),
    "/members/:id": await first(page, "/api/v1/members", (member) => member.kind === "adult"),
    "/statements/:id": await first(page, "/api/v1/statements"),
    "/rules/:id": await first(page, "/api/v1/rules"),
    "/rules/:id/history": await first(page, "/api/v1/rules"),
    "/templates/:id": (await call(page, "POST", "/api/v1/split-templates", template) as { id: string }).id,
    "/rules/runs/:id": (await call(page, "POST", "/api/v1/reclassify-runs", run) as { id: string }).id,
  };
  await mkdir(dirname(IDS), { recursive: true });
  await writeFile(IDS, JSON.stringify(ids));
  await page.context().storageState({ path: STATE.ada });
});

test("Bia signs in, and her language is English", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "bia");
  await call(page, "PATCH", "/api/v1/auth/me", { locale: "en" });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.context().storageState({ path: STATE.bia });
});
