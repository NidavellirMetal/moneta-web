import { useTranslation } from "react-i18next";

import { formatMinor } from "../../domain/format.ts";
import { useLocale } from "./useLocale.ts";

/**
 * An amount in a table, a list, or a card. Money in has a plus, the weight, and
 * green. Money out has a minus and red. The sign says it too, so nobody needs the
 * colour. `plain` is for an amount whose label already says which way the money goes.
 */
export function MoneyCell({ minor, plain = false, testId }: {
  readonly minor: number | null;
  readonly plain?: boolean | undefined;
  readonly testId?: string | undefined;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (minor === null) {
    return (
      <span className="money" data-testid={testId}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("kit.money.missing")}</span>
      </span>
    );
  }
  return (
    <span className={plain ? "money" : toneOf(minor)} data-testid={testId}>
      {formatMinor(minor, locale, { signed: !plain })}
    </span>
  );
}

function toneOf(minor: number): string {
  if (minor === 0) {
    return "money";
  }
  return minor > 0 ? "money money-in" : "money money-out";
}
