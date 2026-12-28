import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { preventThen } from "../../app/actions.ts";
import type { SettingsActions } from "../../api/settings.ts";
import { PASSWORD, passwordFault } from "../../domain/settings.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { TextField } from "../kit/Inputs.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { useMissing } from "../useMissing.ts";

const CARD = "password";
const OLD = "password-current";
const NEXT = "password-new";
const AGAIN = "password-again";
const SAVE = "password-save";
const FAILED = "password-error";
/** What a password manager does with the fields. */
const FILL = { old: "current-password", next: "new-password" } as const;

const WRONG = "invalid_credentials";
const NOTHING = { old: "", next: "", again: "" };

/** The error of each field. The fields are checked once the person tried to save. */
function useFaults(typed: typeof NOTHING, tried: boolean, wrong: boolean) {
  const { t } = useTranslation();
  const fault = passwordFault(typed.next, typed.again);
  const empty = typed.old === "";
  const shown = tried ? fault : null;
  return {
    refused: empty || fault !== null,
    old: wrong ? t("set.password_wrong") : tried && empty ? t("login.required") : null,
    next: shown === "short" ? t("set.password_short", { least: PASSWORD.least }) : null,
    again: shown === "different" ? t("set.password_different") : null,
  };
}

/** Change the password. The engine then ends every session of the person. */
export function Password({ actions, onEnded }: { readonly actions: SettingsActions; readonly onEnded: () => void }) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const saving = useAction();
  const attempt = useMissing(form);
  const [typed, setTyped] = useState(NOTHING);
  const set = (patch: Partial<typeof NOTHING>) => { setTyped((now) => ({ ...now, ...patch })); };
  const wrong = saving.failure?.code === WRONG;
  const faults = useFaults(typed, attempt.tried > 0, wrong);
  const save = () => {
    if (attempt.refuse(faults.refused)) {
      return;
    }
    saving.run(() => actions.changePassword(typed.old, typed.next), () => {
      setTyped(NOTHING);
      attempt.forget();
      onEnded();
    });
  };
  return (
    <Card title={t("set.password")} testId={CARD}>
      <p className="muted">{t("set.password_text")}</p>
      <form ref={form} className="dialog-fields" noValidate onSubmit={preventThen(save)}>
        <TextField label={t("set.password_current")} testId={OLD} type="password" autoComplete={FILL.old} maxLength={PASSWORD.most} value={typed.old} error={faults.old} onText={(old) => { set({ old }); }} />
        <TextField
          label={t("set.password_new")}
          help={t("set.password_help", { least: PASSWORD.least })}
          testId={NEXT}
          type="password"
          autoComplete={FILL.next}
          maxLength={PASSWORD.most}
          value={typed.next}
          error={faults.next}
          onText={(next) => { set({ next }); }}
        />
        <TextField label={t("set.password_again")} testId={AGAIN} type="password" autoComplete={FILL.next} maxLength={PASSWORD.most} value={typed.again} error={faults.again} onText={(again) => { set({ again }); }} />
        <div className="actions"><Button variant="primary" type="submit" testId={SAVE} busy={saving.busy}>{t("set.password_save")}</Button></div>
        <Alert testId={FAILED} failure={wrong ? null : saving.failure} />
      </form>
    </Card>
  );
}
