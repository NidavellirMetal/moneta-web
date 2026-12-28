import type { Client } from "openapi-fetch";

import { outcome, parsed, type Failure } from "./outcome.ts";
import { nameActions, type NameActions } from "./ruleCatalog.ts";
import type { components, paths } from "../generated/schema.ts";

type TestBody = components["schemas"]["TestBody"];

export interface SavedRule {
  readonly id: string;
  readonly version: number;
  /** Its place in the order, when the engine says so. */
  readonly priority?: number | null;
}

/** One registered line that the draft matches. */
interface TestSample {
  readonly id: string;
  readonly description: string;
  readonly amountMinor: number;
  /** A person chose the labels, so the draft leaves the line as it is. */
  readonly manual: boolean;
  readonly linked: boolean;
  /** The rule that decides before the draft, by name. */
  readonly shadowedBy: string | null;
}

export interface TestReport {
  readonly matched: number;
  readonly changes: number;
  readonly pending: number;
  /** The period has more lines than the test reads. */
  readonly truncated: boolean;
  readonly sample: readonly TestSample[];
  /** What the draft does with one invented line: nothing, a match that another rule decides, or it decides. */
  readonly tried: "no" | "matched" | "decided" | null;
}

export interface RuleSave {
  readonly name: string;
  readonly description: string;
  readonly groupId: string;
  readonly enabled: boolean;
  readonly note: string;
  readonly match: Record<string, unknown>;
  readonly action: Record<string, unknown>;
  readonly version: number | null;
  readonly ruleId: string | null;
  /** The suggestion that a new rule answers. The engine accepts it with the rule. */
  readonly suggestionId?: string | null;
}

/** Reads and writes for the editor. None of these register a line. */
export interface EditorActions extends NameActions {
  readonly loadRule: (id: string) => Promise<{ readonly rule: unknown } | Failure>;
  readonly createRule: (body: RuleSave) => Promise<SavedRule | Failure>;
  readonly saveRule: (body: RuleSave) => Promise<SavedRule | Failure>;
  readonly validateRule: (match: Record<string, unknown>, action: Record<string, unknown>) => Promise<{ readonly issues: readonly string[] } | Failure | null>;
  readonly testRule: (body: TestBody) => Promise<TestReport | Failure>;
}

/** Engine calls for the rule editor. */
export function editorActions(api: Client<paths>): EditorActions {
  return {
    ...nameActions(api),
    loadRule: (id) => loadRule(api, id),
    createRule: (body) => createRule(api, body),
    saveRule: (body) => saveRule(api, body),
    validateRule: (match, action) => validateRule(api, match, action),
    testRule: (body) => testRule(api, body),
  };
}

/** One stored rule. */
export async function loadRule(api: Client<paths>, id: string): Promise<{ readonly rule: unknown } | Failure> {
  const sent = await outcome(api.GET("/api/v1/rules/{rule_id}", { params: { path: { rule_id: id } } }));
  return sent.kind === "ok" ? { rule: sent.data } : sent;
}

/** Save a new rule. */
export async function createRule(api: Client<paths>, body: RuleSave): Promise<SavedRule | Failure> {
  return parsed(await outcome(api.POST("/api/v1/rules", { body: createBody(body) })), readSaved);
}

/** Replace a rule when If-Match is its version. A conflict carries the current rule on the body. */
export async function saveRule(api: Client<paths>, body: RuleSave): Promise<SavedRule | Failure> {
  const sent = await outcome(api.PATCH("/api/v1/rules/{rule_id}", {
    params: { path: { rule_id: body.ruleId ?? "" }, header: { "if-match": String(body.version ?? "") } },
    body: {
      name: body.name,
      // Null means that the description did not change, so an empty text takes it away.
      description: body.description,
      group_id: body.groupId === "" ? null : body.groupId,
      clear_group: body.groupId === "",
      match: body.match,
      action: body.action,
      enabled: body.enabled,
      change_note: body.note === "" ? null : body.note,
    },
  }));
  return parsed(sent, readSaved);
}

/** Check a draft. Null means the engine accepted it. */
export async function validateRule(
  api: Client<paths>,
  match: Record<string, unknown>,
  action: Record<string, unknown>,
): Promise<{ readonly issues: readonly string[] } | Failure | null> {
  const sent = await outcome(api.POST("/api/v1/rules:validate", { body: { match, action } }));
  if (sent.kind === "ok") {
    return null;
  }
  return sent.fields.length > 0 ? { issues: sent.fields.map((field) => field.pointer) } : sent;
}

/** Score a draft against history, or one synthetic line. */
export async function testRule(api: Client<paths>, body: TestBody): Promise<TestReport | Failure> {
  return parsed(await outcome(api.POST("/api/v1/rules:test", { body })), readReport);
}

/** Counts and the sample. An ad-hoc body is the trace instead. */
export function readReport(value: unknown): TestReport | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  const adHoc = record(body.ad_hoc);
  if (adHoc !== null) {
    return { matched: 0, changes: 0, pending: 0, truncated: false, sample: [], tried: triedOf(adHoc) };
  }
  const matched = whole(body.matched_count);
  const changes = whole(body.changes_count);
  const pending = whole(body.pending_matched_count);
  if (matched === null || changes === null || pending === null || !Array.isArray(body.sample)) {
    return null;
  }
  return { matched, changes, pending, truncated: body.truncated === true, sample: body.sample.flatMap(readSample), tried: null };
}

function triedOf(adHoc: Record<string, unknown>): "no" | "matched" | "decided" {
  if (adHoc.matched !== true) {
    return "no";
  }
  return adHoc.decided === true ? "decided" : "matched";
}

function readSaved(value: unknown): SavedRule | null {
  const body = record(value);
  const version = whole(body?.version);
  if (body === null || typeof body.id !== "string" || version === null) {
    return null;
  }
  return { id: body.id, version, priority: whole(body.priority) };
}

function readSample(value: unknown): TestSample[] {
  const body = record(value);
  if (body === null || typeof body.id !== "string" || typeof body.description_norm !== "string") {
    return [];
  }
  const amount = whole(body.amount_minor);
  if (amount === null) {
    return [];
  }
  return [{
    id: body.id,
    description: body.description_norm,
    amountMinor: amount,
    manual: body.manual === true,
    linked: body.linked === true,
    shadowedBy: text(record(body.shadowed_by)?.name) || null,
  }];
}

function createBody(body: RuleSave): {
  name: string;
  description: string | null;
  group_id?: string;
  match: Record<string, unknown>;
  action: Record<string, unknown>;
  enabled: boolean;
  change_note: string | null;
  suggestion_id: string | null;
} {
  const draft = {
    name: body.name,
    description: body.description === "" ? null : body.description,
    match: body.match,
    action: body.action,
    enabled: body.enabled,
    change_note: body.note === "" ? null : body.note,
    suggestion_id: body.suggestionId ?? null,
  };
  if (body.groupId === "") {
    return draft;
  }
  return { ...draft, group_id: body.groupId };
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
