import { useTranslation } from "react-i18next";

import { formatMinor } from "../../domain/format.ts";
import type { CardStatement } from "../../domain/statements.ts";
import { Badge } from "../kit/Badge.tsx";
import { useLocale } from "../kit/useLocale.ts";

/** The first thing that is still open on a statement, in words. */
export function StatusBadge({ statement }: { readonly statement: CardStatement }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { status, pendingCount, debitDifferenceMinor, linesDifferenceMinor } = statement;
  const amount = (minor: number | null) => formatMinor(Math.abs(minor ?? 0), locale);
  if (status === "reconciled") {
    return <Badge tone="ok">{t("statements.reconciled")}</Badge>;
  }
  if (status === "missing_debit") {
    return <Badge tone="warn">{t("statements.missing_debit")}</Badge>;
  }
  if (status === "debit_mismatch") {
    return <Badge tone="warn">{t("statements.debit_mismatch", { amount: amount(debitDifferenceMinor) })}</Badge>;
  }
  return pendingCount > 0
    ? <Badge tone="warn">{t("kit.count.pending", { count: pendingCount })}</Badge>
    : <Badge tone="warn">{t("statements.lines_missing", { amount: amount(linesDifferenceMinor) })}</Badge>;
}
