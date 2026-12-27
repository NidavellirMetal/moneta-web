import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import { runHref, windowReady, type RunWindow } from "../../domain/reclassify.ts";
import type { TxnCatalog } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { WindowFields } from "../RunScreen.tsx";

const OPEN = "txn-reapply";
const FORM = "txn-reapply-form";
const GO = "txn-reapply-go";
const ERROR = "txn-reapply-error";
const EMPTY: RunWindow = { from: "", to: "", accountId: "", includeManual: false };

/** Run the present rules over a period. The run page shows what would change, and nothing changes before that. */
export function Reapply({ catalog, runs, onNavigate }: {
  readonly catalog: TxnCatalog;
  readonly runs: RunActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<RunWindow | null>(null);
  const previewing = useAction(JSON.stringify(draft));
  const preview = (window: RunWindow) => {
    if (windowReady(window)) {
      previewing.run(() => runs.preview(window), (result) => { onNavigate(runHref(result.id, window)); });
    }
  };
  return (
    <>
      <Button testId={OPEN} onClick={() => { setDraft(EMPTY); }}>{t("run.reapply")}</Button>
      {draft === null ? null : (
        <Dialog
          title={t("run.reapply")}
          testId={FORM}
          busy={previewing.busy}
          onClose={() => { setDraft(null); }}
          onSubmit={() => { preview(draft); }}
          actions={(
            <Button testId={GO} type="submit" variant="primary" busy={previewing.busy} blocked={windowReady(draft) ? null : t("txn.window")}>
              {t("run.preview")}
            </Button>
          )}
        >
          <WindowFields value={draft} accounts={catalog.accounts} onChange={setDraft} />
          <Alert testId={ERROR} failure={previewing.failure} />
        </Dialog>
      )}
    </>
  );
}
