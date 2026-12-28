import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";

import { password, type Person } from "./people.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

interface Options {
  /** Refused answers that a test provokes, such as `401 /api/v1/auth/me`. */
  readonly refused: string[];
}

/**
 * A page that fails its test on an uncaught error, a console error, a request that did not
 * get an answer, and an answer of 400 or more. A policy that blocks a file is one of these.
 */
export const test = base.extend<Options>({
  refused: [[], { option: true }],
  page: async ({ page, refused }, run) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => { problems.push(`error: ${error.message}`); });
    page.on("console", (message) => {
      // The browser repeats each refused answer here without its address. The next handlers name it.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
        problems.push(`console: ${message.text()}`);
      }
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "";
      // The client drops a read when its page closes.
      if (reason !== "net::ERR_ABORTED") {
        problems.push(`${reason} ${request.url()}`);
      }
    });
    page.on("response", (response) => {
      const answer = `${String(response.status())} ${new URL(response.url()).pathname}`;
      if (response.status() >= 400 && !refused.includes(answer)) {
        problems.push(answer);
      }
    });
    await run(page);
    expect(problems).toEqual([]);
  },
});

export { expect };

/** Fill in the sign-in form that is on screen. */
export async function signIn(page: Page, person: Person): Promise<void> {
  await page.getByTestId("login-username").fill(person);
  await page.getByTestId("login-password").fill(password());
  await page.getByTestId("login-password").press("Enter");
  await expect(page.getByTestId("page-title")).toBeVisible();
}

/** Wait until the page has read what it shows. */
export async function settled(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-testid$='-loading']")).toHaveCount(0);
}

/** No finding of axe for WCAG 2.2 A and AA (WEB-A11Y-001). */
export async function accessible(page: Page): Promise<void> {
  await still(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(violations.map((rule) => ({ rule: rule.id, nodes: rule.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`) }))).toEqual([]);
}

/** Wait until no colour or place is on its way to another one. A half-way colour has a contrast that nobody reads. */
async function still(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // A change of this moment starts its transition in the next frame.
    await new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); });
    const ending = document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.allSettled(ending.map((one) => one.finished));
  });
}

/** Nothing makes the page itself scroll sideways. */
export async function fits(page: Page): Promise<void> {
  const over = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(over).toBeLessThanOrEqual(0);
}
