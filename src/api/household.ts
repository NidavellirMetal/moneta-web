import type { Client } from "openapi-fetch";

import {
  readAdjustments,
  readAdults,
  readJoint,
  readMember,
  readScopeId,
  type Adjustment,
  type AdjustmentBody,
  type Adult,
  type JointReport,
  type MemberReport,
  type ReportWindow,
} from "../domain/household.ts";
import { readCategories, type TaxCategory } from "../domain/taxonomy.ts";
import { dataOf, failureOf, firstFailure, isFailure, outcome, parsed, unreadable, type Failure } from "./outcome.ts";
import { fetchAllPages } from "./pagination.ts";
import type { paths } from "../generated/schema.ts";

/** What a report needs beside its figures: the colours, and the scope whose lines it adds up. */
export interface Places {
  readonly categories: readonly TaxCategory[];
  /** Empty when the household has no such scope. */
  readonly scopeId: string;
}

export interface JointPage extends Places {
  readonly report: JointReport;
  readonly adjustments: readonly Adjustment[];
}

export interface MemberPage extends Places {
  readonly report: MemberReport;
}

/** What Conjunta and Pessoal ask the engine to do. None of the calls registers a line. */
export interface HouseholdActions {
  readonly loadJoint: (window: ReportWindow) => Promise<JointPage | Failure>;
  readonly loadAdults: () => Promise<{ readonly adults: readonly Adult[] } | Failure>;
  readonly loadMember: (id: string, window: ReportWindow) => Promise<MemberPage | Failure>;
  readonly addAdjustment: (body: AdjustmentBody) => Promise<Failure | null>;
  readonly removeAdjustment: (id: string) => Promise<Failure | null>;
}

/** Engine calls for the joint and member reports. */
export function householdActions(api: Client<paths>): HouseholdActions {
  return {
    loadJoint: (window) => loadJoint(api, window),
    loadAdults: () => loadAdults(api),
    loadMember: (id, window) => loadMember(api, id, window),
    addAdjustment: async (body) => failureOf(await outcome(api.POST("/api/v1/settings/settlement-adjustments", { body }))),
    removeAdjustment: async (id) => failureOf(await outcome(api.DELETE("/api/v1/settings/settlement-adjustments/{adjustment_id}", {
      params: { path: { adjustment_id: id } },
    }))),
  };
}

const ALL = { params: { query: { limit: 200 } } } as const;

/** Read the joint figures, and what was agreed outside the ledger. The request always uses corrected mode. */
export async function loadJoint(api: Client<paths>, window: ReportWindow): Promise<JointPage | Failure> {
  const [answer, places, adjustments] = await Promise.all([
    outcome(api.GET("/api/v1/reports/joint", { params: { query: query(window) } })),
    loadPlaces(api, null),
    loadAdjustments(api),
  ]);
  const report = parsed(answer, readJoint);
  if (isFailure(report)) {
    return report;
  }
  if (isFailure(places)) {
    return places;
  }
  return isFailure(adjustments) ? adjustments : { report, adjustments: adjustments.rows, ...places };
}

/** Read the adults the Pessoal list can open. */
export async function loadAdults(api: Client<paths>): Promise<{ readonly adults: readonly Adult[] } | Failure> {
  const page = await outcome(api.GET("/api/v1/members", ALL));
  return parsed(page, (data) => {
    const adults = readAdults(data);
    return adults === null ? null : { adults };
  });
}

/** Read one adult. The request always uses corrected mode. */
export async function loadMember(api: Client<paths>, id: string, window: ReportWindow): Promise<MemberPage | Failure> {
  const [answer, places] = await Promise.all([
    outcome(api.GET("/api/v1/reports/members/{member_id}", { params: { path: { member_id: id }, query: query(window) } })),
    loadPlaces(api, id),
  ]);
  const report = parsed(answer, readMember);
  if (isFailure(report)) {
    return report;
  }
  return isFailure(places) ? places : { report, ...places };
}

async function loadPlaces(api: Client<paths>, memberId: string | null): Promise<Places | Failure> {
  const [scopes, categories] = await Promise.all([
    outcome(api.GET("/api/v1/scopes", ALL)),
    outcome(api.GET("/api/v1/categories", ALL)),
  ]);
  const failed = firstFailure(scopes, categories);
  const catalog = readCategories(dataOf(categories));
  if (failed !== null) {
    return failed;
  }
  return catalog === null ? unreadable() : { categories: catalog, scopeId: readScopeId(dataOf(scopes), memberId) };
}

/** Every adjustment, the newest first. The transfer adds all of them up, so a part of the list would not explain it. */
async function loadAdjustments(api: Client<paths>): Promise<{ readonly rows: readonly Adjustment[] } | Failure> {
  const failures: Failure[] = [];
  const rows = await fetchAllPages(async (cursor) => {
    const page = await outcome(api.GET("/api/v1/settings/settlement-adjustments", { params: { query: { limit: 200, cursor } } }));
    const read = parsed(page, readAdjustments);
    if (isFailure(read)) {
      failures.push(read);
      return { items: [], next_cursor: null };
    }
    return { items: read, next_cursor: dataOf(page)?.next_cursor ?? null };
  });
  return failures[0] ?? { rows };
}

function query(window: ReportWindow): { from: string; to: string; group: ReportWindow["group"]; mode: "corrected" } {
  return { from: window.from, to: window.to, group: window.group, mode: "corrected" };
}
