import { useTranslation } from "react-i18next";

import type { AccountKind } from "../../domain/accounts.ts";

/** The name of each kind of account. */
export function useKinds(): Readonly<Record<AccountKind, string>> {
  const { t } = useTranslation();
  return {
    checking: t("accounts.kinds.checking"),
    credit_card: t("accounts.kinds.credit_card"),
    cash: t("accounts.kinds.cash"),
    investment: t("accounts.kinds.investment"),
    external: t("accounts.kinds.external"),
  };
}
