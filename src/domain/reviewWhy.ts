/** Why the engine proposed the labels of a line that waits. Pure. */

import { percentOf, ranks } from "./explain.ts";
import { guessOf, type Guess } from "./guesses.ts";

/** The explanation of a staged row, without the notes for a developer. */
export interface ProposalWhy {
  /** What decided, or `manual` after an edit. */
  readonly step: string;
  /** The kind of link, when the line follows another. */
  readonly linker: string;
  readonly rule: { readonly id: string; readonly name: string } | null;
  /** Of `total` earlier lines of the merchant, `same` had these labels. */
  readonly history: { readonly same: number; readonly total: number } | null;
  /** How sure the model is of its first scope and category, whichever is lower. */
  readonly percent: number | null;
  /** The best three categories of the model, the most likely first. */
  readonly guesses: readonly Guess[];
}

export function readWhy(value: unknown): ProposalWhy | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  const scopes = ranks(body.model, "scopes");
  const labels = ranks(body.model, "labels");
  const first = [scopes[0], labels[0]].flatMap((rank) => rank === undefined ? [] : [rank.percent]);
  return {
    step: text(body.step),
    linker: text(body.linker),
    rule: ruleOf(body),
    history: historyOf(body.history),
    percent: first.length === 0 ? null : Math.min(...first),
    guesses: labels.map(guessOf),
  };
}

function ruleOf(body: Record<string, unknown>): ProposalWhy["rule"] {
  const id = text(body.rule_id);
  const name = text(body.rule_name);
  return id === "" || name === "" ? null : { id, name };
}

/** The engine sends the share of the winning labels, not their number. */
function historyOf(value: unknown): ProposalWhy["history"] {
  const body = record(value);
  if (body === null || percentOf(body.share) === null || typeof body.count !== "number") {
    return null;
  }
  return { same: Math.round(body.count * Number(body.share)), total: body.count };
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
