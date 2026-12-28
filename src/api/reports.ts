import type { Client } from "openapi-fetch";

import { readAnnual, readTags, readTrend, reportDays, type AnnualReport, type ReportQuery, type TagReport, type TagTotal, type TrendReport } from "../domain/reports.ts";
import { readCategories, readTags as readTagNames, type TaxCategory } from "../domain/taxonomy.ts";
import type { Subcategory, TxnCatalog } from "../domain/txnRead.ts";
import { loadCatalog, loadSubcategories } from "./ledger.ts";
import { isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import { everyPage } from "./pages.ts";
import type { paths } from "../generated/schema.ts";

/** Every year, and the categories for the colours. */
export interface AnnualPage {
  readonly report: AnnualReport;
  readonly categories: readonly TaxCategory[];
}

/** A tag with the id that the list of lines filters by. */
export interface TagLine extends TagTotal {
  /** Empty when the list of tags does not have it. */
  readonly id: string;
}

interface TagPage {
  readonly pendingCount: number;
  readonly pendingMinor: number;
  readonly tags: readonly TagLine[];
}

/** What was spent on one member of the household in a year. */
interface PersonTotal {
  readonly id: string;
  readonly name: string;
  readonly totalMinor: number;
}

interface PeoplePage {
  readonly pendingCount: number;
  readonly pendingMinor: number;
  /** The largest first. */
  readonly people: readonly PersonTotal[];
}

/** Reads of the reports page. Nothing here registers a line. */
export interface ReportActions {
  readonly annual: () => Promise<AnnualPage | Failure>;
  readonly trend: (query: ReportQuery) => Promise<TrendReport | Failure>;
  readonly tags: (year: string) => Promise<TagPage | Failure>;
  readonly people: (year: string) => Promise<PeoplePage | Failure>;
  /** What a trend can be about. */
  readonly catalog: () => Promise<TxnCatalog | Failure>;
  readonly subcategories: (categoryId: string) => Promise<{ readonly rows: readonly Subcategory[] } | Failure>;
}

export function reportActions(api: Client<paths>): ReportActions {
  return {
    annual: () => loadAnnual(api),
    trend: (query) => loadTrend(api, query),
    tags: (year) => loadTags(api, year),
    people: (year) => loadPeople(api, year),
    catalog: () => loadCatalog(api),
    subcategories: (categoryId) => loadSubcategories(api, categoryId),
  };
}

const ALL = { params: { query: { limit: 200 } } } as const;

async function loadAnnual(api: Client<paths>): Promise<AnnualPage | Failure> {
  const [answer, categories] = await Promise.all([
    outcome(api.GET("/api/v1/reports/annual")),
    outcome(api.GET("/api/v1/categories", ALL)),
  ]);
  const report = parsed(answer, readAnnual);
  const catalog = parsed(categories, readCategories);
  if (isFailure(report)) {
    return report;
  }
  return isFailure(catalog) ? catalog : { report, categories: catalog };
}

/** The report has the names of the tags, and the list of lines wants their ids. */
async function loadTags(api: Client<paths>, year: string): Promise<TagPage | Failure> {
  const [answer, names] = await Promise.all([
    outcome(api.GET("/api/v1/reports/tags", { params: { query: reportDays({ year, years: 1 }) } })),
    everyPage((query) => outcome(api.GET("/api/v1/tags", { params: { query } }))),
  ]);
  const report = parsed(answer, readTags);
  const known = parsed(names, readTagNames);
  if (isFailure(report)) {
    return report;
  }
  return isFailure(known) ? known : withIds(report, new Map(known.map(({ id, name }) => [name, id])));
}

function withIds(report: TagReport, ids: ReadonlyMap<string, string>): TagPage {
  return { ...report, tags: report.tags.map((tag) => ({ ...tag, id: ids.get(tag.name) ?? "" })) };
}

async function loadTrend(api: Client<paths>, query: Pick<ReportQuery, "year" | "years" | "dimension" | "key">): Promise<TrendReport | Failure> {
  return parsed(await outcome(api.GET("/api/v1/reports/trends", {
    params: { query: { ...reportDays(query), dimension: query.dimension, key: keyOf(query) } },
  })), readTrend);
}

/** The engine compares a merchant as the ledger keeps it: capitals, no accents, and one space between words. */
function keyOf({ dimension, key }: Pick<ReportQuery, "dimension" | "key">): string {
  return dimension === "merchant" ? key.normalize("NFKD").replaceAll(/\p{M}/gu, "").toUpperCase().replaceAll(/\s+/gu, " ").trim() : key;
}

/** The engine has no report by person, so this adds up one series for each member. A household has a few. */
async function loadPeople(api: Client<paths>, year: string): Promise<PeoplePage | Failure> {
  const members = parsed(await outcome(api.GET("/api/v1/members", ALL)), readNames);
  if (isFailure(members)) {
    return members;
  }
  const series = await Promise.all(members.map(({ id }) => loadTrend(api, { year, years: 1, dimension: "beneficiary", key: id })));
  const failed = series.find((item) => isFailure(item));
  if (failed !== undefined) {
    return failed;
  }
  const known = series.flatMap((item) => isFailure(item) ? [] : [item]);
  const people = members.map(({ id, name }, index) => ({ id, name, totalMinor: totalOf(known[index]) }));
  return {
    pendingCount: known[0]?.pendingCount ?? 0,
    pendingMinor: known[0]?.pendingMinor ?? 0,
    people: people.filter((row) => row.totalMinor !== 0).sort((a, b) => b.totalMinor - a.totalMinor),
  };
}

function totalOf(report: TrendReport | undefined): number {
  return (report?.points ?? []).reduce((sum, point) => sum + point.amountMinor, 0);
}

function readNames(value: unknown): readonly { readonly id: string; readonly name: string }[] | null {
  const items = typeof value === "object" && value !== null && "items" in value ? value.items : null;
  return Array.isArray(items)
    ? items.flatMap((item: unknown) => typeof item === "object" && item !== null && "id" in item && "display_name" in item
      && typeof item.id === "string" && typeof item.display_name === "string" ? [{ id: item.id, name: item.display_name }] : [])
    : null;
}
