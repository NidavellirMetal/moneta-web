import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { RunActions } from "../../api/reclassify.ts";
import type { TxnCatalog } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { PreviewDialog } from "../rules/PreviewDialog.tsx";

const OPEN = "txn-reapply";

/** Run the present rules over a period. */
export function Reapply({ catalog, runs, onNavigate }: {
  readonly catalog: TxnCatalog;
  readonly runs: RunActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button testId={OPEN} onClick={() => { setOpen(true); }}>{t("run.reapply")}</Button>
      {open ? <PreviewDialog accounts={catalog.accounts} runs={runs} onClose={() => { setOpen(false); }} onNavigate={onNavigate} /> : null}
    </>
  );
}
