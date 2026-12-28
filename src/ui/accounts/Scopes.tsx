import { useState } from "react";
import { useTranslation } from "react-i18next";

import { scopeCode, type Scope } from "../../domain/accounts.ts";
import { labelBody, missingEnglish } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { TextField } from "../kit/Inputs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { SaveDialog } from "../SaveDialog.tsx";
import type { SetupProps } from "./props.ts";
import { Shares } from "./Shares.tsx";

const LIST = "scopes-list";
const NEW = "scopes-new";
const DIALOG = "scope";
const PT = "scope-pt";
const EN = "scope-en";
/** The limit of the engine. */
const LONGEST = 80;
/** The code of a joint scope that is added here. */
const JOINT = "joint";

type Open = { readonly scope: Scope | null } | null;

/** The names of the scopes, and how the joint one is shared. */
export function Scopes(props: SetupProps) {
  const { page, actions, onChanged } = props;
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const joint = page.scopes.filter((scope) => scope.joint);
  return (
    <>
      <Card
        title={t("accounts.scopes")}
        actions={joint.length === 0 ? <Button variant="primary" testId={NEW} onClick={() => { setOpen({ scope: null }); }}>{t("accounts.joint_new")}</Button> : null}
      >
        <p className="muted">{t("accounts.scopes_text")}</p>
        <ul className="lines" aria-label={t("accounts.scopes")} data-testid={LIST}>
          {page.scopes.map((scope) => <Line key={scope.id} scope={scope} members={page.members} onEdit={() => { setOpen({ scope }); }} />)}
        </ul>
      </Card>
      {joint.map((scope) => <Shares key={scope.id} scope={scope} {...props} />)}
      {open === null ? null : <ScopeDialog scope={open.scope} scopes={page.scopes} actions={actions} onSaved={onChanged} onClose={() => { setOpen(null); }} />}
    </>
  );
}

function Line({ scope, members, onEdit }: { readonly scope: Scope; readonly members: SetupProps["page"]["members"]; readonly onEdit: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const name = labelText(scope.label, locale);
  const owner = members.find((member) => member.id === scope.memberId)?.name ?? "";
  const kind = scope.joint ? t("accounts.joint") : t("accounts.personal", { name: owner });
  return (
    <li>
      <span className="lines-main">
        <span>{name}</span>
        <span className="muted">{missingEnglish(scope.label) ? `${kind} · ${t("accounts.no_english")}` : kind}</span>
      </span>
      <Button aria-label={t("accounts.edit_name", { name })} onClick={onEdit}>{t("accounts.edit")}</Button>
    </li>
  );
}

/** Rename a scope, or add the joint one. */
function ScopeDialog({ scope, scopes, actions, onSaved, onClose }: {
  readonly scope: Scope | null;
  readonly scopes: readonly Scope[];
  readonly actions: SetupProps["actions"];
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const before = scope?.label ?? { pt: "", en: "" };
  const [label, setLabel] = useState(before);
  return (
    <SaveDialog
      title={scope === null ? t("accounts.joint_new") : t("accounts.edit_name", { name: labelText(scope.label, locale) })}
      testId={DIALOG}
      dirty={label.pt !== before.pt || label.en !== before.en}
      body={labelBody(label.pt, label.en)}
      done={scope === null ? t("accounts.joint_added") : t("accounts.scope_saved")}
      onSave={(sent) => scope === null
        ? actions.createScope({ code: scopeCode(JOINT, "", scopes), label: sent, kind: "joint", member_id: null })
        : actions.renameScope(scope.id, sent)}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => (
        <>
          <TextField label={t("accounts.name_pt")} testId={PT} maxLength={LONGEST} value={label.pt} error={need(label.pt.trim() === "")} onText={(pt) => { setLabel((now) => ({ ...now, pt })); }} />
          <TextField label={t("accounts.name_en")} help={t("accounts.english_help")} testId={EN} maxLength={LONGEST} value={label.en} onText={(en) => { setLabel((now) => ({ ...now, en })); }} />
        </>
      )}
    </SaveDialog>
  );
}
