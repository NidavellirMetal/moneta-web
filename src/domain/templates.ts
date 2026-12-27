/** Split templates: how to cut a line of any amount into parts. Pure. */

import type { Locale } from "./format.ts";

/** `fixed` holds minor units, `percent` basis points, and `ratio` a weight. `remainder` takes what is left. */
export const SHARES = ["percent", "fixed", "ratio", "remainder"] as const;

export type Share = (typeof SHARES)[number];

/** What a part of a template is for. The labels are codes. */
interface TemplateLabels {
  readonly scopeCode: string;
  readonly categoryCode: string;
  readonly subcategoryCode: string | null;
  readonly beneficiaryId: string | null;
  readonly tags: readonly string[];
}

export interface TemplatePart extends TemplateLabels {
  readonly share: Share;
  readonly value: number;
}

export interface SplitTemplate {
  readonly id: string;
  readonly name: string;
  readonly parts: readonly TemplatePart[];
}

/** One part that a template gives for one amount. */
export interface TemplateShare extends TemplateLabels {
  readonly amountMinor: number;
}

/** The longest name that the engine takes. */
export const LONGEST_NAME = 80;

const WHOLE = 10_000;
const FIELDS = { fixed: "minor", percent: "bp", ratio: "weight" } as const;

/** One page of templates, or null for a body that is not one. */
export function readTemplates(body: unknown): { readonly rows: readonly SplitTemplate[]; readonly next: string | null } | null {
  const { items, next_cursor: next } = record(body);
  return Array.isArray(items) ? { rows: items.flatMap((item) => readTemplate(item) ?? []), next: text(next) || null } : null;
}

export function readTemplate(value: unknown): SplitTemplate | null {
  const { id, name, parts } = record(value);
  return text(id) === "" || !Array.isArray(parts) ? null : { id: text(id), name: text(name), parts: parts.flatMap(partOf) };
}

function partOf(value: unknown): TemplatePart[] {
  const row = record(value);
  const share = SHARES.find((known) => known === row.part);
  return share === undefined ? [] : [{ ...labelsOf(row), share, value: share === "remainder" ? 0 : whole(row[FIELDS[share]]) }];
}

function labelsOf(row: Record<string, unknown>): TemplateLabels {
  return {
    scopeCode: text(row.scope_code),
    categoryCode: text(row.category_code),
    subcategoryCode: text(row.subcategory_code) || null,
    beneficiaryId: text(row.beneficiary_id) || null,
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string") : [],
  };
}

/** The parts of a preview, or null for a body that is not one. */
export function readShares(body: unknown): readonly TemplateShare[] | null {
  const { allocations } = record(body);
  return Array.isArray(allocations)
    ? allocations.map((item) => ({ ...labelsOf(record(item)), amountMinor: whole(record(item).amount_minor) }))
    : null;
}

/** Why the engine would refuse these parts, or null. */
export type TemplateProblem = "labels" | "percent_sum" | "mixed_shares" | "two_remainders";

export function templateProblem(parts: readonly TemplatePart[]): TemplateProblem | null {
  const count = (share: Share) => parts.filter((part) => part.share === share).length;
  const open = count("remainder") + count("ratio") > 0;
  const percents = parts.filter((part) => part.share === "percent").reduce((sum, part) => sum + part.value, 0);
  const checks: readonly (readonly [boolean, TemplateProblem])[] = [
    [parts.some((part) => part.scopeCode === "" || part.categoryCode === ""), "labels"],
    [count("percent") > 0 && count("ratio") > 0, "mixed_shares"],
    [count("remainder") > 1, "two_remainders"],
    [count("percent") > 0 && (percents > WHOLE || (!open && percents !== WHOLE)), "percent_sum"],
  ];
  return checks.find(([wrong]) => wrong)?.[1] ?? null;
}

/** How a split is kept: as shares of any amount, or as amounts that stay the same. */
export type KeepAs = "percent" | "fixed";

/** A template from the parts of one line. The last part takes the rest, so that every amount fits. */
export function templateFrom(shares: readonly TemplateShare[], keep: KeepAs): readonly TemplatePart[] {
  const total = shares.reduce((sum, share) => sum + share.amountMinor, 0);
  return shares.map(({ amountMinor, ...labels }, index) => {
    if (index === shares.length - 1) {
      return { ...labels, share: "remainder", value: 0 };
    }
    const value = keep === "fixed" ? Math.abs(amountMinor) : Math.trunc((amountMinor * WHOLE) / (total === 0 ? 1 : total));
    return { ...labels, share: keep, value };
  });
}

/** A whole or decimal percent, with a comma or a point, in basis points. */
export function parseBasisPoints(typed: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(typed.trim());
  if (match === null) {
    return null;
  }
  const value = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return value > WHOLE ? null : value;
}

/** Basis points as a person types them, such as 33,33. */
export function percentText(basisPoints: number, locale: Locale): string {
  const cents = String(basisPoints % 100).padStart(2, "0").replace(/0+$/, "");
  return `${String(Math.trunc(basisPoints / 100))}${cents === "" ? "" : `${locale === "en" ? "." : ","}${cents}`}`;
}

/** A weight of one or more. */
export function parseWeight(typed: string): number | null {
  return /^[1-9]\d{0,5}$/.test(typed.trim()) ? Number(typed) : null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function whole(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) ? value : 0;
}
