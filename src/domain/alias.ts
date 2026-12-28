import type { Alias } from "./workbench.ts";

/** What the engine takes for a merchant name. */
const LONGEST_PATTERN = 200;
const LONGEST_NAME = 80;
const HIGHEST = 1000;

/** The form of a merchant name, as the person writes it. */
export interface AliasForm {
  readonly pattern: string;
  readonly canonical: string;
  readonly priority: string;
  readonly regex: boolean;
}

export type AliasField = "pattern" | "canonical" | "priority";

/** The form of a stored name, or an empty one. */
export function aliasForm(alias: Alias | null): AliasForm {
  return alias === null
    ? { pattern: "", canonical: "", priority: "0", regex: false }
    : { pattern: alias.pattern, canonical: alias.canonical, priority: String(alias.priority), regex: alias.regex };
}

/** The fields that the engine would refuse. */
export function aliasProblems(form: AliasForm): readonly AliasField[] {
  const priority = Number(form.priority);
  const fits = (text: string, longest: number) => text.trim() !== "" && text.trim().length <= longest;
  const ranked = form.priority.trim() !== "" && Number.isInteger(priority) && priority >= 0 && priority <= HIGHEST;
  return [
    ...(fits(form.pattern, LONGEST_PATTERN) ? [] : ["pattern" as const]),
    ...(fits(form.canonical, LONGEST_NAME) ? [] : ["canonical" as const]),
    ...(ranked ? [] : ["priority" as const]),
  ];
}

/** The names in the order that the engine tries them: the highest number first. */
export function byRank(aliases: readonly Alias[]): readonly Alias[] {
  return [...aliases].sort((left, right) => right.priority - left.priority || left.pattern.localeCompare(right.pattern));
}
