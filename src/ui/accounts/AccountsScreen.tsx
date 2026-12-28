import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { AccountActions } from "../../api/accounts.ts";
import { ACCOUNT_TABS, accountsHref, accountTab } from "../../domain/accounts.ts";
import { Tabs } from "../kit/Tabs.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Accounts } from "./Accounts.tsx";
import { Members } from "./Members.tsx";
import { Scopes } from "./Scopes.tsx";

const PREFIX = "accounts";
const TABS = "accounts-tabs";

const TAB_KEY = { accounts: "accounts.accounts", members: "accounts.members", shares: "accounts.shares" } as const;

const VIEWS = { accounts: Accounts, members: Members, shares: Scopes } as const;

/** Where the money is, who the household is, and how the joint part is shared. */
export function AccountsScreen({ path, actions, onNavigate, now = new Date() }: {
  readonly path: string;
  readonly actions: AccountActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.load(), [actions]));
  const tab = accountTab(path);
  const View = VIEWS[tab];
  const what = t("accounts.what");
  return (
    <>
      <Tabs
        label={t("accounts.pages")}
        items={ACCOUNT_TABS.map((id) => ({ id, label: t(TAB_KEY[id]), href: accountsHref(id) }))}
        current={tab}
        testId={TABS}
        onNavigate={onNavigate}
      />
      {loaded.value === null
        ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={PREFIX} what={what} load={loaded} />
            <View page={loaded.value} actions={actions} now={now} onChanged={loaded.reload} />
          </>
        )}
    </>
  );
}
