import type { RuleGroup, RuleRow } from "../../domain/rules.ts";
import type { Finding, Suggestion } from "../../domain/workbench.ts";
import type { Selection } from "../kit/look.ts";
import type { Sentences } from "./sentences.ts";

/** What a person can do with one rule of the list. */
export interface RowActs {
  /** The whole list is on the screen, so the order can change. */
  readonly able: boolean;
  /** The rule that a request changes now. */
  readonly writing: string | null;
  readonly setEnabled: (rule: RuleRow, on: boolean) => void;
  readonly duplicate: (rule: RuleRow) => void;
  readonly restore: (rule: RuleRow) => void;
  readonly archive: (rule: RuleRow) => void;
  readonly apply: (rule: RuleRow) => void;
  readonly move: (rule: RuleRow, delta: -1 | 1) => void;
  readonly onNavigate: (path: string) => void;
}

/** What the table and the blocks of the list get. */
export interface RulesShown {
  readonly rows: readonly RuleRow[];
  readonly groups: readonly RuleGroup[];
  readonly sentences: Sentences;
  readonly selection: Selection<RuleRow>;
  readonly acts: RowActs;
}

export function ruleHrefOf(rule: RuleRow): string {
  return `/rules/${rule.id}`;
}

/** What the engine keeps from the last check of the rules. */
export interface Findings {
  readonly items: readonly Finding[];
  readonly complete: boolean;
}

/** The rules that the confirmed lines suggest, with the ones that were put off. */
export interface Suggested {
  readonly items: readonly Suggestion[];
  readonly complete: boolean;
}
