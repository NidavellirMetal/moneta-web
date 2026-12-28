import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import { runHref, windowReady, type RunWindow } from "../../domain/reclassify.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { EMPTY_WINDOW, WindowFields } from "./WindowFields.tsx";

const FORM = "run-dialog";
const GO = "run-preview";
const ERROR = "run-preview-error";

/** Run the rules, or one of them, over a period. The run page shows what would change, and nothing changes before that. */
export function PreviewDialog({ rule, start = EMPTY_WINDOW, accounts, runs, onClose, onNavigate }: {
  /** Only this rule. Without it, all the rules that are on. */
  readonly rule?: { readonly id: string; readonly name: string } | undefined;
  /** The period to begin with. */
  readonly start?: RunWindow | undefined;
  readonly accounts: readonly { readonly id: string; readonly name: string }[];
  readonly runs: Pick<RunActions, "preview">;
  readonly onClose: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(start);
  const previewing = useAction(JSON.stringify(draft));
  const preview = () => {
    if (windowReady(draft)) {
      previewing.run(() => runs.preview(draft, rule?.id), (result) => { onNavigate(runHref(result.id, draft)); });
    }
  };
  return (
    <Dialog
      title={rule === undefined ? t("run.reapply") : t("run.apply_rule", { name: rule.name })}
      description={t("run.dialog_text")}
      testId={FORM}
      busy={previewing.busy}
      onClose={onClose}
      onSubmit={preview}
      actions={(
        <Button testId={GO} type="submit" variant="primary" busy={previewing.busy} blocked={windowReady(draft) ? null : t("txn.window")}>
          {t("run.preview")}
        </Button>
      )}
    >
      <WindowFields value={draft} accounts={accounts} onChange={setDraft} />
      <Alert testId={ERROR} failure={previewing.failure} />
    </Dialog>
  );
}
