import { useTranslation } from "react-i18next";

import { formatMonth } from "../../domain/format.ts";
import { halfOf } from "../../domain/household.ts";
import { monthName } from "../../domain/period.ts";
import { useLocale } from "../kit/useLocale.ts";

/** The name of a month, a semester, or a year: long for a table, and short under a chart. */
export function usePeriodName(): (period: string, length?: "long" | "short") => string {
  const { t } = useTranslation();
  const locale = useLocale();
  return (period, length = "long") => {
    const half = halfOf(period);
    if (half !== null) {
      return length === "long" ? t("report.half_of", { half: half.half, year: half.year }) : t("report.half", { half: half.half });
    }
    return length === "long" ? formatMonth(period, locale) : monthName(period, locale, "short");
  };
}
