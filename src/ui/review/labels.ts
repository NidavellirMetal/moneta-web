import type { PartSource } from "../../domain/txnRead.ts";

type SourceKey =
  | "review.source_rule"
  | "review.source_history"
  | "review.source_model"
  | "review.source_manual"
  | "review.source_legacy"
  | "review.source_inherited"
  | "review.source_template";

/** Where a proposal came from. The keys are written out, so the translation check sees each one. */
export function sourceLabel(t: (key: SourceKey) => string, source: PartSource): string {
  const labels: Record<PartSource, () => string> = {
    rule: () => t("review.source_rule"),
    history: () => t("review.source_history"),
    model: () => t("review.source_model"),
    manual: () => t("review.source_manual"),
    legacy: () => t("review.source_legacy"),
    inherited: () => t("review.source_inherited"),
    template: () => t("review.source_template"),
  };
  return labels[source]();
}
