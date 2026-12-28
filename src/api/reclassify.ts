import type { Client } from "openapi-fetch";

import { loadCatalog } from "./ledger.ts";
import { isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import {
  readCursor,
  readRows,
  readRun,
  readRuns,
  type DiffRow,
  type RunView,
  type RunWindow,
} from "../domain/reclassify.ts";
import type { TxnCatalog } from "../domain/txnRead.ts";
import type { components, paths } from "../generated/schema.ts";

type ApplyBody = components["schemas"]["ApplyBody"];

export interface RunPage {
  readonly run: RunView;
  /** The rule that ran alone, by name. */
  readonly ruleName: string | null;
  readonly rows: readonly DiffRow[];
  readonly catalog: TxnCatalog;
  /** False when the preview has more lines than one page reads. */
  readonly complete: boolean;
}

export interface ApplyOutcome {
  readonly status: string;
  readonly written: number;
  readonly jobId: string;
}

/** Preview, read, apply, and undo. Applying queues a job. It does not register an import. */
export interface RunActions {
  /** With a rule, only that rule runs. */
  readonly preview: (value: RunWindow, ruleId?: string) => Promise<{ readonly id: string } | Failure>;
  readonly list: () => Promise<{ readonly items: readonly RunView[]; readonly complete: boolean } | Failure>;
  /** The preview without its lines, for a page that waits for the apply. */
  readonly state: (id: string) => Promise<RunView | Failure>;
  readonly load: (id: string) => Promise<RunPage | Failure>;
  readonly apply: (id: string, hash: string, body: ApplyBody) => Promise<ApplyOutcome | Failure>;
  readonly revert: (id: string) => Promise<{ readonly reverted: number; readonly skipped: number } | Failure>;
}

const CAP = 5;

/** Engine calls for a reclassify preview. */
export function runActions(api: Client<paths>): RunActions {
  return {
    preview: (value, ruleId) => previewRun(api, value, ruleId),
    list: () => loadRuns(api),
    state: (id) => readOne(api, id),
    load: (id) => loadRun(api, id),
    apply: (id, hash, body) => applyRun(api, id, hash, body),
    revert: (id) => revertRun(api, id),
  };
}

/** Store a preview of the current rules. Registered lines stay as they are. */
export async function previewRun(api: Client<paths>, value: RunWindow, ruleId?: string): Promise<{ readonly id: string } | Failure> {
  const which = ruleId === undefined ? { kind: "ruleset" as const } : { kind: "rule" as const, rule_id: ruleId };
  const sent = await outcome(api.POST("/api/v1/reclassify-runs", { body: { ...which, filter: filterOf(value) } }));
  return parsed(sent, (data) => {
    const run = readRun(data);
    return run === null ? null : { id: run.id };
  });
}

/** One preview, its lines, and the names of what those lines have. */
export async function loadRun(api: Client<paths>, id: string): Promise<RunPage | Failure> {
  const [run, catalog, page] = await Promise.all([readOne(api, id), loadCatalog(api), loadRows(api, id)]);
  if (isFailure(run)) {
    return run;
  }
  if (isFailure(catalog)) {
    return catalog;
  }
  if (isFailure(page)) {
    return page;
  }
  return { run, ruleName: await nameOf(api, run.ruleId), rows: page.rows, catalog, complete: page.complete };
}

async function readOne(api: Client<paths>, id: string): Promise<RunView | Failure> {
  return parsed(await outcome(api.GET("/api/v1/reclassify-runs/{run_id}", { params: { path: { run_id: id } } })), readRun);
}

/** The name is an extra, so the page opens without it. */
async function nameOf(api: Client<paths>, ruleId: string | null): Promise<string | null> {
  if (ruleId === null) {
    return null;
  }
  const sent = await outcome(api.GET("/api/v1/rules/{rule_id}", { params: { path: { rule_id: ruleId } } }));
  return sent.kind === "ok" ? sent.data.name : null;
}

/** The previews that the engine still has. */
async function loadRuns(api: Client<paths>): Promise<{ readonly items: readonly RunView[]; readonly complete: boolean } | Failure> {
  const items: RunView[] = [];
  let cursor = "";
  for (let page = 0; page < CAP; page += 1) {
    const sent = await outcome(api.GET("/api/v1/reclassify-runs", { params: { query: itemQuery(cursor) } }));
    if (sent.kind !== "ok") {
      return sent;
    }
    items.push(...readRuns(sent.data));
    const next = readCursor(sent.data);
    if (next === null) {
      return { items, complete: true };
    }
    cursor = next;
  }
  return { items, complete: false };
}

/** Queue the accepted lines when the preview hash still matches. */
export async function applyRun(
  api: Client<paths>,
  id: string,
  hash: string,
  body: ApplyBody,
): Promise<ApplyOutcome | Failure> {
  const sent = await outcome(api.POST("/api/v1/reclassify-runs/{run_id}:apply", {
    params: { path: { run_id: id }, header: { "if-match": hash } },
    body,
  }));
  return parsed(sent, readApply);
}

/** Restore lines that still match the applied preview. */
export async function revertRun(
  api: Client<paths>,
  id: string,
): Promise<{ readonly reverted: number; readonly skipped: number } | Failure> {
  const sent = await outcome(api.POST("/api/v1/reclassify-runs/{run_id}:revert", { params: { path: { run_id: id } } }));
  return parsed(sent, readRevert);
}

async function loadRows(api: Client<paths>, id: string): Promise<{ readonly rows: readonly DiffRow[]; readonly complete: boolean } | Failure> {
  const rows: DiffRow[] = [];
  let cursor = "";
  let page = 0;
  let complete = false;
  while (page < CAP) {
    const sent = await outcome(api.GET("/api/v1/reclassify-runs/{run_id}/items", {
      params: { path: { run_id: id }, query: itemQuery(cursor) },
    }));
    if (sent.kind !== "ok") {
      return sent;
    }
    rows.push(...readRows(sent.data));
    const next = readCursor(sent.data);
    page += 1;
    if (next === null) {
      complete = true;
      break;
    }
    cursor = next;
  }
  return { rows, complete };
}

function itemQuery(cursor: string): { limit: number; cursor?: string } {
  const query: { limit: number; cursor?: string } = { limit: 200 };
  if (cursor !== "") {
    query.cursor = cursor;
  }
  return query;
}

function filterOf(value: RunWindow): { from: string; to: string; include_manual: boolean; account_ids?: string[] } {
  const filter = { from: value.from, to: value.to, include_manual: value.includeManual };
  if (value.accountId === "") {
    return filter;
  }
  return { ...filter, account_ids: [value.accountId] };
}

function readApply(value: unknown): ApplyOutcome | null {
  const body = record(value);
  const written = whole(body?.written);
  if (body === null || typeof body.status !== "string" || written === null) {
    return null;
  }
  return { status: body.status, written, jobId: typeof body.job_id === "string" ? body.job_id : "" };
}

function readRevert(value: unknown): { readonly reverted: number; readonly skipped: number } | null {
  const body = record(value);
  const reverted = whole(body?.reverted);
  const skipped = whole(body?.skipped_modified);
  if (reverted === null || skipped === null) {
    return null;
  }
  return { reverted, skipped };
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function whole(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return null;
  }
  return value;
}
