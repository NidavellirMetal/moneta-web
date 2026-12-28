import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import type { TxnDetail } from "../../domain/txnRead.ts";
import { preventThen } from "../../app/actions.ts";
import { Button } from "../kit/Button.tsx";
import { Field } from "../kit/Field.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const NOTE = "txn-notes";
const SAVE = "txn-notes-save";
const ERROR = "txn-notes-error";
/** The limit of the engine. */
const LONGEST = 2000;

/** The note of a line, in place. */
export function Notes({ line, actions, onSaved }: {
  readonly line: TxnDetail;
  readonly actions: LedgerActions;
  readonly onSaved: (line: TxnDetail) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [typed, setTyped] = useState<string | null>(null);
  const saving = useAction(line.id);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = typed ?? line.notes;
  const save = () => {
    const kept = text.trim();
    saving.run(() => actions.note(line.id, kept === "" ? null : kept), (next) => {
      // The person can go on typing while the save runs.
      setTyped((now) => now === typed ? null : now);
      field.current?.focus();
      onSaved(next);
      toast({ text: t("txn.note_saved") });
    });
  };
  return (
    <form className="line-form" onSubmit={preventThen(save)}>
      <h3>{t("txn.section_notes")}</h3>
      <Field label={t("txn.note")}>
        {(control) => <textarea ref={field} {...control} data-testid={NOTE} rows={3} maxLength={LONGEST} value={text} onChange={(event) => { setTyped(event.target.value); }} />}
      </Field>
      <Alert testId={ERROR} failure={saving.failure} />
      {text.trim() === line.notes ? null : (
        <div className="actions"><Button type="submit" testId={SAVE} busy={saving.busy}>{t("txn.note_save")}</Button></div>
      )}
    </form>
  );
}
