import { join } from "node:path";

const FOLDER = join(import.meta.dirname, "..", ".state");

/** The two people of the household. Ada reads Portuguese, and Bia reads English. */
export const STATE = { ada: join(FOLDER, "ada.json"), bia: join(FOLDER, "bia.json") } as const;

export type Person = keyof typeof STATE;

/** Real ids for the paths that hold one. The setup writes them. */
export const IDS = join(FOLDER, "ids.json");

/** The generated password of both. */
export function password(): string {
  const value = process.env.E2E_PASSWORD ?? "";
  if (value === "") {
    throw new Error("E2E_PASSWORD is empty. Run scripts/e2e.sh.");
  }
  return value;
}
