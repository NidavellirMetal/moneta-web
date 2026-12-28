import type { Client } from "openapi-fetch";

import {
  readCash,
  readCashback,
  readCashCatalog,
  readPrograms,
  programShown,
  type CashbackPage,
  type CashBody,
  type CashPage,
} from "../domain/extra.ts";
import type { ReportWindow } from "../domain/household.ts";
import { dataOf, failureOf, firstFailure, isFailure, outcome, parsed, unreadable, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

/** Reads for Cashback and Dinheiro. Only `saveCash` registers a line. */
export interface ExtraActions {
  /** An empty or unknown programme is the first one. */
  readonly loadCashback: (year: number, program: string) => Promise<CashbackPage | Failure>;
  readonly loadCashPage: (window: ReportWindow) => Promise<CashPage | Failure>;
  /** An equal line is refused with `duplicate_line`, unless `again` says that it is another one. */
  readonly saveCash: (body: CashBody, again: boolean) => Promise<Failure | null>;
}

/** Engine calls for the two pages. */
export function extraActions(api: Client<paths>): ExtraActions {
  return {
    loadCashback: (year, program) => loadCashback(api, year, program),
    loadCashPage: (window) => loadCashPage(api, window),
    saveCash: (body, again) => saveCash(api, body, again),
  };
}

/**
 * The programmes, and one of them for one year. The list comes first, because
 * the engine refuses a report of a programme that it does not have.
 */
export async function loadCashback(api: Client<paths>, year: number, code: string): Promise<CashbackPage | Failure> {
  const programs = parsed(await outcome(api.GET("/api/v1/cashback/programs", { params: { query: { limit: 200 } } })), readPrograms);
  if (isFailure(programs)) {
    return programs;
  }
  const program = programShown(programs, code);
  if (program === null) {
    return { programs, report: null };
  }
  const report = parsed(await outcome(api.GET("/api/v1/reports/cashback", {
    params: { query: { year, program: program.code, include_inactive: !program.active } },
  })), readCashback);
  return isFailure(report) ? report : { programs, report };
}

/** The cash report and the catalogs the form needs. */
export async function loadCashPage(
  api: Client<paths>,
  window: ReportWindow,
): Promise<CashPage | Failure> {
  const report = await outcome(api.GET("/api/v1/reports/cash", { params: { query: { from: window.from, to: window.to } } }));
  const accounts = await outcome(api.GET("/api/v1/accounts", { params: { query: { limit: 200 } } }));
  const scopes = await outcome(api.GET("/api/v1/scopes", { params: { query: { limit: 200 } } }));
  const categories = await outcome(api.GET("/api/v1/categories", { params: { query: { limit: 200 } } }));
  const failed = firstFailure(report, accounts, scopes, categories);
  if (failed !== null) {
    return failed;
  }
  const months = readCash(dataOf(report));
  const catalog = readCashCatalog(dataOf(accounts), dataOf(scopes), dataOf(categories));
  if (months === null || catalog === null) {
    return unreadable();
  }
  return { report: months, catalog };
}

/** Register a cash line. Submitting the form is the confirmation. */
export async function saveCash(api: Client<paths>, body: CashBody, again: boolean): Promise<Failure | null> {
  return failureOf(await outcome(api.POST("/api/v1/transactions", { body: { ...body, allow_duplicate: again } })));
}
