import type { paths } from "../generated/schema.ts";

/** One rule on the workbench list. Stats are the counters the engine stores. */
export interface RuleRow {
  readonly id: string;
  readonly name: string;
  readonly priority: number | null;
  readonly enabled: boolean;
  readonly groupId: string;
  readonly origin: string;
  readonly archived: boolean;
  readonly hits30: number;
  readonly hitsTotal: number;
  readonly overridden: number;
  readonly lint: readonly string[];
  readonly rulesetVersion: number;
  /** The condition and the action as the engine stores them. */
  readonly match: unknown;
  readonly action: unknown;
}

export interface RulePage {
  readonly items: readonly RuleRow[];
  readonly next: string | null;
}

export interface RuleGroup {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly sort: number;
}

/** The rules of the list: the ones in use, only the ones that are on or off, or the archived ones. */
export const STATES = ["on", "off", "archived"] as const;

type RuleState = (typeof STATES)[number];

/** What a check of the rules can find. */
export const LINTS = ["unreachable", "conflict", "never_matched", "high_override", "stale_reference", "broad_match"] as const;

export type Lint = (typeof LINTS)[number];

/** Filters the list route accepts. An empty string means the filter is off. */
export interface RuleQuery {
  readonly q: string;
  readonly groupId: string;
  readonly state: "" | RuleState;
  readonly origin: "" | RuleOrigin;
  readonly lint: "" | Lint;
}

/** The list without a filter. */
export const EVERY_RULE: RuleQuery = { q: "", groupId: "", state: "", origin: "", lint: "" };

export const ORIGINS = ["manual", "from_transaction", "suggestion", "imported"] as const;

type RuleOrigin = (typeof ORIGINS)[number];

export type BulkOp = "enable" | "disable" | "archive" | "move";

/** `/rules/new` or `/rules/:id`. Null on the list. */
export function ruleEditorId(path: string): string | null {
  const value = bare(path);
  if (!value.startsWith("/rules/")) {
    return null;
  }
  const id = value.slice("/rules/".length);
  if (id === "" || id.includes("/")) {
    return null;
  }
  return id;
}

/** Read the list filters from the address. */
export function ruleQuery(path: string): RuleQuery {
  const params = new URLSearchParams(path.split("?")[1] ?? "");
  return {
    q: params.get("q") ?? "",
    groupId: params.get("group") ?? "",
    state: oneOf(STATES, params.get("state")),
    origin: oneOf(ORIGINS, params.get("origin")),
    lint: oneOf(LINTS, params.get("lint")),
  };
}

/** Address for one filter set. */
export function ruleHref(query: RuleQuery): string {
  const params = new URLSearchParams();
  setParam(params, "q", query.q);
  setParam(params, "group", query.groupId);
  setParam(params, "state", query.state);
  setParam(params, "origin", query.origin);
  setParam(params, "lint", query.lint);
  const text = params.toString();
  if (text === "") {
    return "/rules";
  }
  return `/rules?${text}`;
}

/** Reorder is unambiguous only for the full active list. */
export function canReorder(query: RuleQuery): boolean {
  return ruleHref(query) === ruleHref(EVERY_RULE);
}

/** Query string fields for `GET /rules`. Without a state the engine leaves the archived rules out. */
export function listQuery(query: RuleQuery, cursor: string): ListQuery {
  return {
    limit: 200,
    ...asked("q", query.q.trim()),
    ...asked("group_id", query.groupId),
    ...STATE_QUERY[query.state],
    ...(query.origin === "" ? {} : { origin: query.origin }),
    ...asked("lint_code", query.lint),
    ...asked("cursor", cursor),
  };
}

type ListQuery = NonNullable<paths["/api/v1/rules"]["get"]["parameters"]["query"]>;

const STATE_QUERY: Readonly<Record<RuleQuery["state"], ListQuery>> = {
  "": {},
  on: { enabled: true },
  off: { enabled: false },
  archived: { archived: true },
};

/** A field of the query, or nothing for an empty text. */
function asked(key: "q" | "group_id" | "lint_code" | "cursor", value: string): ListQuery {
  return value === "" ? {} : { [key]: value };
}

/** Active rules first by priority. A missing priority stays last. */
export function byPriority(rules: readonly RuleRow[]): readonly RuleRow[] {
  return [...rules].sort(priorityOrder);
}

/** Follow a saved id order, dropping ids the page no longer has. */
export function ordered(rules: readonly RuleRow[], ids: readonly string[]): readonly RuleRow[] {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const found: RuleRow[] = [];
  for (const id of ids) {
    const rule = byId.get(id);
    if (rule !== undefined) {
      found.push(rule);
    }
  }
  return found;
}

/** Swap one id with its neighbour. Null at either end or when the id is absent. */
export function moveId(ids: readonly string[], id: string, delta: -1 | 1): readonly string[] | null {
  const index = ids.indexOf(id);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= ids.length) {
    return null;
  }
  const copy = [...ids];
  const current = copy[index];
  const swapped = copy[next];
  if (current === undefined || swapped === undefined) {
    return null;
  }
  copy[index] = swapped;
  copy[next] = current;
  return copy;
}

/** Alt+Arrow moves the focused rule. Any other key does not. */
export function moveKey(key: string, alt: boolean): -1 | 1 | null {
  if (!alt) {
    return null;
  }
  if (key === "ArrowUp") {
    return -1;
  }
  if (key === "ArrowDown") {
    return 1;
  }
  return null;
}

/** True when both lists name the same ids in the same order. */
export function sameOrder(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((id, index) => id === right[index]);
}

/**
 * How often a person changed what the rule proposed, in percent. The engine
 * counts a proposal that was kept as a hit, and a changed one apart. Null for
 * a rule that nobody has judged.
 */
export function overridePercent(overridden: number, kept: number): number | null {
  const judged = overridden + kept;
  return judged <= 0 ? null : Math.round((overridden * 100) / judged);
}

/** An order that is not saved yet, after the rules were read again. A new rule goes last, as in the engine. */
export function mergeOrder(ids: readonly string[], rules: readonly RuleRow[]): readonly string[] {
  const present = rules.map((rule) => rule.id);
  return [...ids.filter((id) => present.includes(id)), ...present.filter((id) => !ids.includes(id))];
}

/** One page of rules. A body without `items` is refused. */
export function readRules(value: unknown): RulePage | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  const items: RuleRow[] = [];
  for (const item of body.items) {
    const row = record(item);
    const parsed = row === null ? null : readRule(row);
    if (parsed !== null) {
      items.push(parsed);
    }
  }
  return { items, next: textOrNull(body.next_cursor) };
}

/** One page of groups. */
export function readGroups(value: unknown): readonly RuleGroup[] | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  const items: RuleGroup[] = [];
  for (const item of body.items) {
    const row = record(item);
    const parsed = row === null ? null : readGroup(row);
    if (parsed !== null) {
      items.push(parsed);
    }
  }
  return items;
}

/** How many rules a reorder or a bulk edit changed. */
export function readUpdated(value: unknown): number | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  return whole(body.updated);
}

function readRule(row: Record<string, unknown>): RuleRow | null {
  const version = whole(row.ruleset_version);
  if (typeof row.id !== "string" || typeof row.name !== "string" || row.name === "" || version === null) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    priority: whole(row.priority),
    enabled: row.enabled === true,
    groupId: text(row.group_id),
    origin: text(row.origin),
    archived: archivedAt(row.archived_at),
    ...counters(row.stats),
    lint: strings(row.lint_codes),
    rulesetVersion: version,
    match: row.match,
    action: row.action,
  };
}

function counters(value: unknown): { readonly hits30: number; readonly hitsTotal: number; readonly overridden: number } {
  const stats = record(value);
  return {
    hits30: count(stats, "hits_30d"),
    hitsTotal: count(stats, "hits_total"),
    overridden: count(stats, "overridden_total"),
  };
}

function count(stats: Record<string, unknown> | null, key: string): number {
  if (stats === null) {
    return 0;
  }
  return whole(stats[key]) ?? 0;
}

function archivedAt(value: unknown): boolean {
  return typeof value === "string" && value !== "";
}

function readGroup(row: Record<string, unknown>): RuleGroup | null {
  const sort = whole(row.sort);
  if (typeof row.id !== "string" || typeof row.name !== "string" || row.name === "" || sort === null) {
    return null;
  }
  return { id: row.id, name: row.name, enabled: row.enabled === true, sort };
}

function priorityOrder(left: RuleRow, right: RuleRow): number {
  if (left.priority === null || right.priority === null) {
    if (left.priority === right.priority) {
      return left.name.localeCompare(right.name);
    }
    return left.priority === null ? 1 : -1;
  }
  if (left.priority !== right.priority) {
    return left.priority - right.priority;
  }
  return left.name.localeCompare(right.name);
}

function oneOf<Value extends string>(values: readonly Value[], given: string | null): "" | Value {
  return values.find((value) => value === given) ?? "";
}

function setParam(params: URLSearchParams, key: string, value: string): void {
  if (value !== "") {
    params.set(key, value);
  }
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string" || value === "") {
    return null;
  }
  return value;
}

function strings(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item !== "") {
      found.push(item);
    }
  }
  return found;
}

function bare(path: string): string {
  return path.split("?")[0] ?? path;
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
