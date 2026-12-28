/** The parts of the rules page. None of these register a line. */
export const RULE_TABS = ["list", "suggestions", "diagnostics", "runs", "merchants", "exchange"] as const;

export type RuleTab = (typeof RULE_TABS)[number];

export const RULE_TAB_HREF: Readonly<Record<RuleTab, string>> = {
  list: "/rules",
  suggestions: "/rules/suggestions",
  diagnostics: "/rules/diagnostics",
  runs: "/rules/runs",
  merchants: "/rules/merchants",
  exchange: "/rules/exchange",
};

export interface Suggestion {
  readonly id: string;
  readonly merchant: string;
  readonly sign: string;
  readonly support: number;
  readonly shareBp: number;
  /** The day it comes back, or an empty text when nobody put it off. */
  readonly snoozeUntil: string;
}

export interface Finding {
  readonly id: string;
  readonly ruleId: string;
  readonly code: string;
  /** What it points at: the other rule, the labels people chose, or the codes that are gone. */
  readonly refs: readonly string[];
  /** The version of the rules that was checked. */
  readonly rulesetVersion: number;
}

export interface Alias {
  readonly id: string;
  readonly pattern: string;
  readonly regex: boolean;
  readonly canonical: string;
  readonly priority: number;
}

export interface Revision {
  readonly version: number;
  readonly note: string;
  readonly at: string;
  /** The id of the person who changed it. */
  readonly by: string;
  readonly fields: readonly string[];
  /** The condition and the action of this version. */
  readonly match: unknown;
  readonly action: unknown;
}

/** One entry of the file and what the import does with it. */
export interface PlanStep {
  readonly op: string;
  readonly name: string;
  readonly source: string;
}

interface PlanError {
  readonly pointer: string;
  readonly code: string;
}

export interface ImportPlan {
  readonly groups: readonly PlanStep[];
  readonly rules: readonly PlanStep[];
  readonly templates: readonly PlanStep[];
  readonly aliases: readonly PlanStep[];
  readonly errors: readonly PlanError[];
}

export interface RuleFile {
  readonly format: "moneta-rules";
  readonly schema_version: 1;
  readonly exported_at: string;
  readonly groups: readonly Record<string, unknown>[];
  readonly rules: readonly Record<string, unknown>[];
  readonly split_templates: readonly Record<string, unknown>[];
  readonly merchant_aliases: readonly Record<string, unknown>[];
}

let held: unknown = null;

/** Keep an accepted draft until the editor opens. A reload drops it. */
export function holdProposal(value: unknown): void {
  held = value;
}

/** Read the accepted draft once. */
export function takeProposal(): unknown {
  const value = held;
  held = null;
  return value;
}

/** The part of the rules page that an address opens. */
export function ruleTab(path: string): RuleTab {
  return RULE_TABS.find((tab) => RULE_TAB_HREF[tab] === address(path)) ?? "list";
}

/** The suggestions of today, and the ones a person put off. */
export function bySnooze(items: readonly Suggestion[], today: string): { readonly open: readonly Suggestion[]; readonly later: readonly Suggestion[] } {
  const waits = (item: Suggestion) => item.snoozeUntil > today;
  return { open: items.filter((item) => !waits(item)), later: items.filter(waits) };
}

/** `/rules/:id/history`. */
export function historyId(path: string): string | null {
  const bare = address(path);
  const parts = bare.split("/");
  if (parts.length !== 4 || parts[1] !== "rules" || parts[3] !== "history") {
    return null;
  }
  const id = parts[2];
  if (id === undefined || id === "" || id === "runs") {
    return null;
  }
  return id;
}

/** Share in whole percent. Basis points stay an integer. */
export function sharePercent(shareBp: number): number {
  return Math.trunc(shareBp / 100);
}

/** `moneta-rules-YYYY-MM-DD.moneta-rules.json`. */
export function exportName(day: string): string {
  return `moneta-rules-${day}.moneta-rules.json`;
}

/** Group findings by code, in first-seen order. */
export function grouped(items: readonly Finding[]): readonly { readonly code: string; readonly items: readonly Finding[] }[] {
  const codes = [...new Set(items.map((item) => item.code))];
  return codes.map((code) => ({ code, items: items.filter((item) => item.code === code) }));
}

/** The parts of a rules file, with the text that names one of them. */
const NAMED = { groups: "name", rules: "name", split_templates: "name", merchant_aliases: "pattern" } as const;

type FilePart = keyof typeof NAMED;

/** What a pointer such as `/rules/3/match` names in the file, or null when it names nothing there. */
export function pointed(file: RuleFile, pointer: string): { readonly part: FilePart; readonly name: string } | null {
  const [, list = "", index = ""] = pointer.split("/");
  if (!isPart(list) || index === "") {
    return null;
  }
  const name = text(file[list][Number(index)]?.[NAMED[list]]);
  return name === "" ? null : { part: list, name };
}

function isPart(value: string): value is FilePart {
  return Object.hasOwn(NAMED, value);
}

/** Open suggestions. A bad row is dropped. */
export function readSuggestions(value: unknown): readonly Suggestion[] {
  return rows(value).flatMap(readSuggestion);
}

/** Stored findings. A bad row is dropped. */
export function readFindings(value: unknown): readonly Finding[] {
  return rows(value).flatMap(readFinding);
}

/** Merchant aliases. A bad row is dropped. */
export function readAliases(value: unknown): readonly Alias[] {
  return rows(value).flatMap(aliasOf);
}

/** The next page, or null on the last page. */
export function readCursor(value: unknown): string | null {
  const body = record(value);
  return body !== null && typeof body.next_cursor === "string" ? body.next_cursor : null;
}

/** Revisions in the order the engine returned. A bad row is dropped. */
export function readRevisions(value: unknown): readonly Revision[] {
  return rows(value).flatMap(readRevision);
}

/** One alias from a create or replace. */
export function readAlias(value: unknown): Alias | null {
  const found = aliasOf(value);
  return found[0] ?? null;
}

/** A preview or an apply report. */
export function readPlan(value: unknown): ImportPlan | null {
  const body = record(value);
  const summary = record(body?.summary);
  if (summary === null) {
    return null;
  }
  return {
    groups: steps(summary.groups),
    rules: steps(summary.rules),
    templates: steps(summary.templates),
    aliases: steps(summary.aliases),
    errors: errorRows(body?.errors),
  };
}

/** A portable document. Extra keys are dropped. */
export function readDocument(value: unknown): RuleFile | null {
  const body = record(value);
  if (body === null || body.format !== "moneta-rules" || body.schema_version !== 1 || typeof body.exported_at !== "string") {
    return null;
  }
  return {
    format: "moneta-rules",
    schema_version: 1,
    exported_at: body.exported_at,
    groups: objects(body.groups),
    rules: objects(body.rules),
    split_templates: objects(body.split_templates),
    merchant_aliases: objects(body.merchant_aliases),
  };
}

function address(path: string): string {
  return path.split("?")[0] ?? path;
}

function rows(value: unknown): readonly unknown[] {
  const body = record(value);
  return body !== null && Array.isArray(body.items) ? body.items : [];
}

function readSuggestion(value: unknown): Suggestion[] {
  const body = record(value);
  const support = whole(body?.support);
  const share = whole(body?.share_bp);
  if (body === null || typeof body.id !== "string" || typeof body.merchant_key !== "string" || support === null || share === null) {
    return [];
  }
  return [{ id: body.id, merchant: body.merchant_key, sign: text(body.sign), support, shareBp: share, snoozeUntil: text(body.snooze_until) }];
}

function readFinding(value: unknown): Finding[] {
  const body = record(value);
  if (body === null || typeof body.id !== "string" || typeof body.rule_id !== "string" || typeof body.code !== "string") {
    return [];
  }
  return [{ id: body.id, ruleId: body.rule_id, code: body.code, refs: names(record(body.detail)?.refs), rulesetVersion: whole(body.ruleset_version) ?? 0 }];
}

function aliasOf(value: unknown): Alias[] {
  const body = record(value);
  const priority = whole(body?.priority);
  if (body === null || typeof body.id !== "string" || body.id === "" || typeof body.pattern !== "string" || typeof body.canonical !== "string" || priority === null) {
    return [];
  }
  return [{ id: body.id, pattern: body.pattern, regex: body.is_regex === true, canonical: body.canonical, priority }];
}

function readRevision(value: unknown): Revision[] {
  const body = record(value);
  const version = whole(body?.version);
  if (body === null || version === null) {
    return [];
  }
  const snapshot = record(body.snapshot);
  return [{
    version,
    note: text(body.change_note),
    at: text(body.changed_at),
    by: text(body.changed_by),
    fields: names(body.changed_fields),
    match: snapshot?.match,
    action: snapshot?.action,
  }];
}

function steps(value: unknown): readonly PlanStep[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap(readStep);
}

function readStep(value: unknown): PlanStep[] {
  const body = record(value);
  if (body === null || typeof body.op !== "string" || typeof body.name !== "string") {
    return [];
  }
  return [{ op: body.op, name: body.name, source: text(body.source) }];
}

function errorRows(value: unknown): readonly PlanError[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap(readError);
}

function readError(value: unknown): PlanError[] {
  const body = record(value);
  if (body === null || typeof body.pointer !== "string" || typeof body.code !== "string") {
    return [];
  }
  return [{ pointer: body.pointer, code: body.code }];
}

function objects(value: unknown): readonly Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap(objectRow);
}

function objectRow(value: unknown): Record<string, unknown>[] {
  const body = record(value);
  return body === null ? [] : [body];
}

function names(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item) => typeof item === "string");
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function whole(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return null;
  }
  return value;
}
