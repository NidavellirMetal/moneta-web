import { useState } from "react";
import { useTranslation } from "react-i18next";

import { refusesFiles, type Account, type Scope } from "../../domain/accounts.ts";
import { formatDay } from "../../domain/format.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { AccountDialog } from "./AccountDialog.tsx";
import type { SetupProps } from "./props.ts";
import { useKinds } from "./useKinds.ts";

const NEW = "accounts-new";
const LIST = "accounts-list";
const EMPTY = "accounts-empty";
const BLOCKED = "accounts-blocked";

type Open = { readonly account: Account | null } | null;

/** Every account, and what stops an import. */
export function Accounts({ page, actions, onChanged }: SetupProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const blocked = page.accounts.filter(refusesFiles).map((account) => account.name);
  const add = <Button variant="primary" testId={NEW} onClick={() => { setOpen({ account: null }); }}>{t("accounts.new")}</Button>;
  return (
    <>
      <Notice tone="warn" testId={BLOCKED}>
        {blocked.length === 0 ? null : t("accounts.blocked", { count: blocked.length, names: blocked.join(", ") })}
      </Notice>
      {page.accounts.length === 0
        ? <EmptyState testId={EMPTY} text={t("accounts.none")} action={add} />
        : (
          <>
            <div className="actions">{add}</div>
            <ul className="lines card" aria-label={t("accounts.accounts")} data-testid={LIST}>
              {page.accounts.map((account) => <Line key={account.id} account={account} scopes={page.scopes} onEdit={() => { setOpen({ account }); }} />)}
            </ul>
          </>
        )}
      {open === null ? null : (
        <AccountDialog account={open.account} scopes={page.scopes} actions={actions} onSaved={onChanged} onClose={() => { setOpen(null); }} />
      )}
    </>
  );
}

function Line({ account, scopes, onEdit }: { readonly account: Account; readonly scopes: readonly Scope[]; readonly onEdit: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const kinds = useKinds();
  const scope = scopes.find((item) => item.id === account.scopeId);
  const facts = [
    kinds[account.kind],
    account.institution,
    account.currency,
    ...(account.last4 === "" ? [] : [t("accounts.ends", { digits: account.last4 })]),
    scope === undefined ? t("accounts.no_scope") : t("accounts.goes_to", { scope: labelText(scope.label, locale) }),
  ];
  return (
    <li>
      <span className="lines-main">
        <span>{account.name}</span>
        <span className="muted">{facts.join(" · ")}</span>
      </span>
      {account.closedOn === "" ? null : <Badge>{t("accounts.closed", { day: formatDay(account.closedOn, locale) })}</Badge>}
      {refusesFiles(account) ? <Badge tone="warn">{t("accounts.refuses")}</Badge> : null}
      <Button aria-label={t("accounts.edit_name", { name: account.name })} onClick={onEdit}>{t("accounts.edit")}</Button>
    </li>
  );
}
