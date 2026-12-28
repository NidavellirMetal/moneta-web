import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AccountActions } from "../../api/accounts.ts";
import { ACCOUNT_KINDS, accountCreate, accountDraft, accountPatch, isCurrency, type Account, type AccountDraft, type Scope } from "../../domain/accounts.ts";
import { labelText } from "../../domain/txnRead.ts";
import { CheckField, SelectField, TextField } from "../kit/Inputs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { SaveDialog } from "../SaveDialog.tsx";
import { useKinds } from "./useKinds.ts";

const DIALOG = "account";
const NAME = "account-name";
const KIND = "account-kind";
const BANK = "account-bank";
const CURRENCY = "account-currency";
const SCOPE = "account-scope";
const CLOSED = "account-closed";
const FORGET = "account-forget-merchant";
/** The limits of the engine. */
const LONGEST = { name: 80, bank: 40, currency: 3 };

interface Shared {
  readonly scopes: readonly Scope[];
  readonly actions: AccountActions;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}

/** Add an account, or change one. */
export function AccountDialog({ account, scopes, actions, onSaved, onClose }: Shared & { readonly account: Account | null }) {
  const { t } = useTranslation();
  const before = accountDraft(account, scopes);
  const [draft, setDraft] = useState(before);
  const set = (patch: Partial<AccountDraft>) => { setDraft((now) => ({ ...now, ...patch })); };
  const shared = { testId: DIALOG, dirty: JSON.stringify(draft) !== JSON.stringify(before), onSaved, onClose };
  const fields = (need: Need) => (
    <>
      <Fields draft={draft} scopes={scopes} need={need} onChange={set} />
      {account === null ? null : <Later before={before} draft={draft} onChange={set} />}
    </>
  );
  return account === null
    ? <SaveDialog {...shared} title={t("accounts.new")} done={t("accounts.added")} body={accountCreate(draft)} onSave={actions.createAccount}>{fields}</SaveDialog>
    : (
      <SaveDialog
        {...shared}
        title={t("accounts.edit_name", { name: account.name })}
        done={t("accounts.saved")}
        body={accountPatch(before, draft)}
        onSave={(body) => actions.saveAccount(account.id, body)}
      >
        {fields}
      </SaveDialog>
    );
}

type Need = (empty: boolean, text?: string) => string | null;

interface PartProps {
  readonly draft: AccountDraft;
  readonly onChange: (patch: Partial<AccountDraft>) => void;
}

function Fields({ draft, scopes, need, onChange }: PartProps & { readonly scopes: readonly Scope[]; readonly need: Need }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const kinds = useKinds();
  return (
    <>
      <TextField label={t("accounts.name")} testId={NAME} maxLength={LONGEST.name} value={draft.name} error={need(draft.name.trim() === "")} onText={(name) => { onChange({ name }); }} />
      <SelectField label={t("accounts.kind")} testId={KIND} value={draft.kind} options={ACCOUNT_KINDS.map((id) => ({ id, name: kinds[id] }))} onPick={(kind) => { onChange({ kind }); }} />
      <TextField label={t("accounts.bank")} testId={BANK} maxLength={LONGEST.bank} value={draft.institution} error={need(draft.institution.trim() === "")} onText={(institution) => { onChange({ institution }); }} />
      <TextField
        label={t("accounts.currency")}
        testId={CURRENCY}
        maxLength={LONGEST.currency}
        value={draft.currency}
        error={need(!isCurrency(draft.currency.trim().toUpperCase()), t("accounts.currency_wrong"))}
        onText={(currency) => { onChange({ currency }); }}
      />
      <SelectField
        label={t("accounts.scope")}
        help={t("accounts.scope_help")}
        testId={SCOPE}
        value={draft.scopeCode}
        options={[{ id: "", name: t("accounts.scope_none") }, ...scopes.map(({ code, label }) => ({ id: code, name: labelText(label, locale) }))]}
        onPick={(scopeCode) => { onChange({ scopeCode }); }}
      />
    </>
  );
}

/** What only an account that exists has. */
function Later({ before, draft, onChange }: PartProps & { readonly before: AccountDraft }) {
  const { t } = useTranslation();
  return (
    <>
      <TextField label={t("accounts.closed_on")} help={t("accounts.closed_help")} testId={CLOSED} type="date" value={draft.closedOn} onText={(closedOn) => { onChange({ closedOn }); }} />
      {before.merchantKey === "" ? null : (
        <CheckField
          label={t("accounts.forget_merchant", { merchant: before.merchantKey })}
          help={t("accounts.forget_help")}
          testId={FORGET}
          checked={draft.merchantKey === ""}
          onChange={(forget) => { onChange({ merchantKey: forget ? "" : before.merchantKey }); }}
        />
      )}
    </>
  );
}
