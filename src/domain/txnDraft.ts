import { openPercents, remainder, sameScopes, scopeSummary, signedLike, type SplitRow, type SplitState } from "./split.ts";
import { partSource, type CodedChoice, type PartSource, type TagChoice } from "./txnRead.ts";

/** One part the engine can store. */
interface AllocationBody {
  readonly scope_code: string;
  readonly category_code: string;
  readonly subcategory_code: string | null;
  readonly beneficiary_id: string | null;
  readonly tags: readonly string[];
  readonly amount_minor: number;
  readonly note: string | null;
  readonly source: PartSource;
}

/** The attestation sent when scope totals move. */
interface AttestationBody {
  readonly by_scope: readonly { readonly scope_id: string; readonly count: number; readonly total_minor: number }[];
  readonly total_count: number;
  readonly total_minor: number;
}

/** The labels a part can have. A part holds ids, and the engine takes codes. */
export interface PartLabels {
  readonly scopes: readonly CodedChoice[];
  readonly categories: readonly CodedChoice[];
  readonly tags: readonly TagChoice[];
  readonly subcategories: readonly CodedChoice[];
  /** The categories whose subcategories were read. */
  readonly known: ReadonlySet<string>;
}

/** The longest note of a part. */
export const LONGEST_NOTE = 200;

/** A replacement, or why it cannot be sent. */
export type AllocationSave =
  | { readonly ok: true; readonly allocations: readonly AllocationBody[]; readonly attestation: AttestationBody | null }
  | { readonly ok: false; readonly reason: "remainder" | "subcategory" | "label" | "tag" | "sign" | "percent" };

type Refusal = (AllocationSave & { readonly ok: false })["reason"];

/** Build a replacement. */
export function allocationSave(state: SplitState, original: readonly SplitRow[], labels: PartLabels): AllocationSave {
  const reason = refusalOf(state, labels);
  if (reason !== null) {
    return { ok: false, reason };
  }
  const allocations = state.rows.flatMap((row) => bodyOf(row, labels) ?? []);
  if (allocations.length !== state.rows.length) {
    return { ok: false, reason: "label" };
  }
  return { ok: true, allocations, attestation: sameScopes(original, state.rows) ? null : attest(state) };
}

function refusalOf(state: SplitState, labels: PartLabels): Refusal | null {
  const { rows, total } = state;
  const names = new Set(labels.tags.map((tag) => tag.name));
  const refusals: readonly (readonly [boolean, Refusal])[] = [
    [rows.some((row) => row.subcategoryId !== null && !labels.known.has(row.categoryId)), "subcategory"],
    [rows.some((row) => !row.tagsKnown || row.tagNames.some((name) => !names.has(name))), "tag"],
    [openPercents(state), "percent"],
    [remainder(total, rows.map((row) => row.amountMinor)) !== 0, "remainder"],
    [rows.some((row) => !signedLike(total, row.amountMinor)), "sign"],
  ];
  return refusals.find(([wrong]) => wrong)?.[1] ?? null;
}

function bodyOf(row: SplitRow, labels: PartLabels): AllocationBody | null {
  const scope = codeOf(labels.scopes, row.scopeId);
  const category = codeOf(labels.categories, row.categoryId);
  const subcategory = row.subcategoryId === null ? null : codeOf(labels.subcategories, row.subcategoryId);
  if (scope === null || category === null || (row.subcategoryId !== null && subcategory === null)) {
    return null;
  }
  return {
    scope_code: scope,
    category_code: category,
    subcategory_code: subcategory,
    beneficiary_id: row.beneficiaryId,
    tags: row.tagNames,
    amount_minor: row.amountMinor,
    note: row.note === "" ? null : row.note,
    source: partSource(row.source),
  };
}

function attest(state: SplitState): AttestationBody {
  const summary = scopeSummary(state.rows, state.total);
  return {
    by_scope: summary.byScope.map((row) => ({
      scope_id: row.scopeId,
      count: row.count,
      total_minor: row.totalMinor,
    })),
    total_count: summary.totalCount,
    total_minor: summary.totalMinor,
  };
}

/** The code of a label, or null for an id that is not in the list. */
export function codeOf(choices: readonly CodedChoice[], id: string): string | null {
  const found = choices.find((choice) => choice.id === id);
  if (found === undefined || found.code.length === 0) {
    return null;
  }
  return found.code;
}
