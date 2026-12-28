import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import { CSV_PARSER } from "../../domain/csvOptions.ts";
import type { ImportCatalog, Profile } from "../../domain/importRead.ts";
import { withProfile } from "../../domain/importWizard.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { Columns } from "./Columns.tsx";

const LIST = "import-profiles";
const EMPTY = "import-profiles-empty";
const DIALOG = "import-profile-remove";
const CONFIRM = "import-profile-remove-confirm";

/** The saved ways to read a CSV. A new one is made when a file is sent. */
export function Profiles({ catalog, actions, onProfiles }: {
  readonly catalog: ImportCatalog;
  readonly actions: ImportActions;
  readonly onProfiles: (profiles: readonly Profile[]) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [editing, setEditing] = useState<Profile | null>(null);
  const [removing, setRemoving] = useState<Profile | null>(null);
  const [left, setLeft] = useState(0);
  const place = useRef<HTMLDivElement>(null);
  // The button that opened the form, or the deleted row, is gone, so the list gets the focus.
  useEffect(() => {
    if (left > 0) {
      place.current?.focus();
    }
  }, [left]);
  const leave = () => {
    setEditing(null);
    setRemoving(null);
    setLeft(left + 1);
  };
  if (editing !== null) {
    return (
      <Columns
        file={null}
        accountId=""
        profile={editing}
        catalog={catalog}
        actions={actions}
        title={t("import.edit_profile", { name: editing.name })}
        save={t("import.save_profile")}
        onCancel={leave}
        onSaved={(saved) => {
          onProfiles(withProfile(catalog.profiles, saved));
          leave();
          toast({ text: t("import.profile_saved") });
        }}
      />
    );
  }
  return (
    <div ref={place} tabIndex={-1} className="import-received import-profiles" role="group" aria-label={t("import.profiles")}>
      {catalog.profiles.length === 0 ? <EmptyState testId={EMPTY} text={t("import.no_profiles")} /> : (
        <>
          <p>{t("import.profiles_text")}</p>
          <ProfileList catalog={catalog} onEdit={setEditing} onRemove={setRemoving} />
        </>
      )}
      {removing === null ? null : (
        <RemoveDialog
          profile={removing}
          actions={actions}
          onClose={() => { setRemoving(null); }}
          onRemoved={() => {
            onProfiles(catalog.profiles.filter((profile) => profile.id !== removing.id));
            leave();
            toast({ text: t("import.profile_removed") });
          }}
        />
      )}
    </div>
  );
}

function ProfileList({ catalog, onEdit, onRemove }: {
  readonly catalog: ImportCatalog;
  readonly onEdit: (profile: Profile) => void;
  readonly onRemove: (profile: Profile) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="lines card" data-testid={LIST}>
      {catalog.profiles.map((profile) => (
        <li key={profile.id}>
          <span className="lines-main">
            <strong>{profile.name}</strong>
            <span>
              {catalog.accounts.find((account) => account.id === profile.accountId)?.name ?? t("import.every_account")}
              {profile.parser === CSV_PARSER && profile.options === null ? <> <Badge tone="warn">{t("import.old")}</Badge></> : null}
            </span>
          </span>
          <span className="import-actions">
            {profile.parser === CSV_PARSER ? <Button variant="quiet" aria-label={t("import.edit_named", { name: profile.name })} onClick={() => { onEdit(profile); }}>{t("import.edit")}</Button> : null}
            <Button variant="quiet" aria-label={t("import.remove_named", { name: profile.name })} onClick={() => { onRemove(profile); }}>{t("import.remove")}</Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

function RemoveDialog({ profile, actions, onClose, onRemoved }: {
  readonly profile: Profile;
  readonly actions: ImportActions;
  readonly onClose: () => void;
  readonly onRemoved: () => void;
}) {
  const { t } = useTranslation();
  const writing = useAction();
  return (
    <Dialog
      testId={DIALOG}
      title={t("import.remove_title", { name: profile.name })}
      description={t("import.remove_text")}
      first="cancel"
      busy={writing.busy}
      onClose={onClose}
      actions={<Button variant="danger" testId={CONFIRM} busy={writing.busy} onClick={() => { writing.run(() => actions.removeProfile(profile.id), onRemoved); }}>{t("import.remove_yes")}</Button>}
    >
      <Alert failure={writing.failure} />
    </Dialog>
  );
}
