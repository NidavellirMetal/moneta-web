/** A split template on many lines. Pure. */

import { scopeSummary } from "./split.ts";
import type { TemplateShare } from "./templates.ts";
import type { AllocationSave } from "./txnDraft.ts";
import type { TxnCatalog, TxnRow } from "./txnRead.ts";

/** The most lines that a template cuts at once, because each one is a request. */
export const MOST_CUTS = 50;

/** What cuts a line as a template says. The line keeps its tags and the note of its part. */
export function cutBody(row: TxnRow, shares: readonly TemplateShare[], catalog: TxnCatalog): AllocationSave & { readonly ok: true } {
  const [part] = row.allocations;
  const own = catalog.tags.filter((tag) => part?.tagIds.includes(tag.id) === true).map((tag) => tag.name);
  const scopes = shares.map((share) => ({ scopeId: catalog.scopes.find((scope) => scope.code === share.scopeCode)?.id ?? "", amountMinor: share.amountMinor }));
  const summary = scopeSummary(scopes, row.amountMinor);
  return {
    ok: true,
    allocations: shares.map((share, index) => ({
      scope_code: share.scopeCode,
      category_code: share.categoryCode,
      subcategory_code: share.subcategoryCode,
      beneficiary_id: share.beneficiaryId,
      tags: [...new Set([...share.tags, ...own])],
      amount_minor: share.amountMinor,
      note: index === 0 && part !== undefined && part.note !== "" ? part.note : null,
      source: "manual",
    })),
    attestation: scopes.every((share) => share.scopeId === part?.scopeId) ? null : {
      by_scope: summary.byScope.map((scope) => ({ scope_id: scope.scopeId, count: scope.count, total_minor: scope.totalMinor })),
      total_count: summary.totalCount,
      total_minor: summary.totalMinor,
    },
  };
}
