import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

import { STATE } from "./tests/people.ts";

type Project = NonNullable<PlaywrightTestConfig["projects"]>[number];

const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 320, height: 640 };

/** Four runs that hold each pair of width, theme, and language. */
const LOOKS = [
  { name: "wide-light-pt", viewport: WIDE, colorScheme: "light", person: "ada" },
  { name: "wide-dark-en", viewport: WIDE, colorScheme: "dark", person: "bia" },
  { name: "narrow-light-en", viewport: NARROW, colorScheme: "light", person: "bia" },
  { name: "narrow-dark-pt", viewport: NARROW, colorScheme: "dark", person: "ada" },
] as const;

const pages = LOOKS.map(({ name, viewport, colorScheme, person }): Project => ({
  name,
  testMatch: "pages.spec.ts",
  dependencies: ["setup"],
  use: { viewport, colorScheme, locale: person === "ada" ? "pt-PT" : "en-GB", storageState: STATE[person] },
}));

export default defineConfig({
  testDir: "tests",
  outputDir: "../test-results",
  reporter: [["list"], ["html", { outputFolder: "../playwright-report" }]],
  forbidOnly: true,
  // A page that passes only on the second try is a defect.
  retries: 0,
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS ?? "2"),
  timeout: 30_000,
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:8080", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: "setup.ts", use: { locale: "pt-PT" } },
    ...pages,
    // The journeys change the data, so they run after every page was read, and one at a time.
    {
      name: "journeys",
      testMatch: "journeys.spec.ts",
      dependencies: pages.map((project) => project.name ?? ""),
      fullyParallel: false,
      use: { viewport: WIDE, colorScheme: "light", locale: "pt-PT" },
    },
  ],
});
