import { useState } from "react";
import { useTranslation } from "react-i18next";

import { scopeCode, withoutScope, type Member } from "../../domain/accounts.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { CheckField, SelectField, TextField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { SaveDialog } from "../SaveDialog.tsx";
import type { SetupProps } from "./props.ts";

const NEW = "members-new";
const LIST = "members-list";
const EMPTY = "members-empty";
const GIVE = "members-scope";
const FAILED = "members-scope-error";
const DIALOG = "member";
const NAME = "member-name";
const KIND = "member-kind";
const SETTLES = "member-settles";
const PAYS = "member-pays";
const ACTIVE = "member-active";
/** The limit of the engine. */
const LONGEST = 80;

type Open = { readonly member: Member | null } | null;

/** The people of the household. They are not the people who sign in. */
export function Members({ page, actions, onChanged }: SetupProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const giving = useAction();
  const [open, setOpen] = useState<Open>(null);
  const bare = new Set(withoutScope(page.members, page.scopes).map((member) => member.id));
  const give = ({ id, name }: Member) => {
    const body = { code: scopeCode("personal", name, page.scopes), label: { "pt-PT": name }, kind: "personal", member_id: id } as const;
    giving.run(() => actions.createScope(body), () => {
      onChanged();
      toast({ text: t("accounts.scope_added", { name }) });
    });
  };
  const add = <Button variant="primary" testId={NEW} onClick={() => { setOpen({ member: null }); }}>{t("accounts.member_new")}</Button>;
  return (
    <>
      <p className="muted">{t("accounts.members_text")}</p>
      <Alert testId={FAILED} failure={giving.failure} />
      {page.members.length === 0
        ? <EmptyState testId={EMPTY} text={t("accounts.members_none")} action={add} />
        : (
          <>
            <div className="actions">{add}</div>
            <ul className="lines card" aria-label={t("accounts.members")} data-testid={LIST}>
              {page.members.map((member) => (
                <li key={member.id}>
                  <Who member={member} />
                  {bare.has(member.id) ? <Button testId={GIVE} busy={giving.busy} aria-label={t("accounts.scope_add_name", { name: member.name })} onClick={() => { give(member); }}>{t("accounts.scope_add")}</Button> : null}
                  <Button aria-label={t("accounts.edit_name", { name: member.name })} onClick={() => { setOpen({ member }); }}>{t("accounts.edit")}</Button>
                </li>
              ))}
            </ul>
          </>
        )}
      {open === null ? null : <MemberDialog member={open.member} actions={actions} onSaved={onChanged} onClose={() => { setOpen(null); }} />}
    </>
  );
}

function Who({ member }: { readonly member: Member }) {
  const { t } = useTranslation();
  const about = [
    member.kind === "adult" ? t("accounts.adult") : t("accounts.child"),
    ...(member.settles ? [t("accounts.settles_short")] : []),
    ...(member.pays ? [t("accounts.pays_short")] : []),
  ];
  return (
    <>
      <span className="lines-main">
        <span>{member.name}</span>
        <span className="muted">{about.join(" · ")}</span>
      </span>
      {member.active ? null : <Badge>{t("accounts.inactive")}</Badge>}
    </>
  );
}

const NOBODY: Omit<Member, "id"> = { name: "", kind: "adult", settles: true, pays: false, active: true };

function MemberDialog({ member, actions, onSaved, onClose }: {
  readonly member: Member | null;
  readonly actions: SetupProps["actions"];
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const before = member ?? NOBODY;
  const [draft, setDraft] = useState(before);
  const set = (patch: Partial<Member>) => { setDraft((now) => ({ ...now, ...patch })); };
  const name = draft.name.trim();
  const settles = draft.kind === "adult" && draft.settles;
  const body = name === "" ? null : { display_name: name, kind: draft.kind, is_settlement_party: settles, pays_joint: settles && draft.pays };
  return (
    <SaveDialog
      title={member === null ? t("accounts.member_new") : t("accounts.edit_name", { name: member.name })}
      testId={DIALOG}
      dirty={JSON.stringify(draft) !== JSON.stringify(before)}
      body={body}
      done={member === null ? t("accounts.member_added") : t("accounts.member_saved")}
      onSave={(sent) => member === null ? actions.createMember(sent) : actions.saveMember(member.id, { ...sent, active: draft.active })}
      onSaved={onSaved}
      onClose={onClose}
    >
      {(need) => (
        <>
          <TextField label={t("accounts.name")} testId={NAME} maxLength={LONGEST} value={draft.name} error={need(name === "")} onText={(text) => { set({ name: text }); }} />
          <SelectField
            label={t("accounts.member_kind")}
            testId={KIND}
            value={draft.kind}
            options={[{ id: "adult", name: t("accounts.adult") }, { id: "child", name: t("accounts.child") }]}
            onPick={(kind) => { set({ kind }); }}
          />
          {draft.kind === "adult" ? <CheckField label={t("accounts.settles")} help={t("accounts.settles_help")} testId={SETTLES} checked={draft.settles} onChange={(checked) => { set({ settles: checked }); }} /> : null}
          {settles ? <CheckField label={t("accounts.pays")} help={t("accounts.pays_help")} testId={PAYS} checked={draft.pays} onChange={(pays) => { set({ pays }); }} /> : null}
          {member === null ? null : <CheckField label={t("accounts.active")} help={t("accounts.active_help")} testId={ACTIVE} checked={draft.active} onChange={(active) => { set({ active }); }} />}
        </>
      )}
    </SaveDialog>
  );
}
