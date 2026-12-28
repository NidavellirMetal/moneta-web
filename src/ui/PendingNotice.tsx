import { useTranslation } from "react-i18next";

import { formatMinor } from "../domain/format.ts";
import { ButtonLink } from "./kit/Button.tsx";
import { Notice } from "./kit/Notice.tsx";
import { useLocale } from "./kit/useLocale.ts";

const REVIEW = "/review";

/** Lines that wait are in no total of a report, so the page says how many there are. */
export function PendingNotice({ prefix, report, onNavigate }: {
  readonly prefix: string;
  /** Null while the report loads. */
  readonly report: { readonly pendingCount: number; readonly pendingMinor: number } | null;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const count = report?.pendingCount ?? 0;
  return (
    <Notice
      tone="warn"
      testId={`${prefix}-pending`}
      action={<ButtonLink href={REVIEW} testId={`${prefix}-review`} onNavigate={onNavigate}>{t("dash.review", { count })}</ButtonLink>}
    >
      {count === 0 ? null : t("report.pending", { count, amount: formatMinor(report?.pendingMinor ?? 0, locale) })}
    </Notice>
  );
}
