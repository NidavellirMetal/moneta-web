import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import type { ImportRow, Reverted } from "../../domain/importRead.ts";
import { linesHref } from "../../domain/importWizard.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const DIALOG = "import-revert";
const EDITED = "import-revert-edited";
const FAILURE = "import-revert-failure";
const CONFIRM = "import-revert-confirm";
const CANCEL = "import-revert-cancel";
const REFUSED = "edited_after_confirm";

interface RevertProps {
  readonly row: ImportRow;
  readonly actions: ImportActions;
  readonly onReverted: (result: Reverted) => void;
  readonly onClose: () => void;
  readonly onNavigate: (path: string) => void;
}

/**
 * Take an import back. The first question says what is lost. When a line was
 * changed after it was registered the engine refuses, and a second question asks.
 */
export function RevertDialog(props: RevertProps) {
  const [edited, setEdited] = useState(false);
  return edited ? <EditedQuestion key={EDITED} {...props} /> : <FirstQuestion key={DIALOG} {...props} onEdited={() => { setEdited(true); }} />;
}

function FirstQuestion({ row, actions, onReverted, onClose, onEdited }: RevertProps & { readonly onEdited: () => void }) {
  const { t } = useTranslation();
  const writing = useAction();
  const lost = [
    row.confirmed > 0 ? t("import.lose_confirmed", { count: row.confirmed }) : "",
    row.pending > 0 ? t("import.lose_pending", { count: row.pending }) : "",
    t("import.revert_again"),
  ];
  return (
    <Dialog
      testId={DIALOG}
      title={t("import.revert_title", { name: row.fileName })}
      description={lost.filter((part) => part !== "").join(" ")}
      first="cancel"
      cancelTestId={CANCEL}
      busy={writing.busy}
      onClose={onClose}
      actions={(
        <Button
          variant="danger"
          testId={CONFIRM}
          busy={writing.busy}
          onClick={() => {
            writing.run(() => actions.revert(row.id, false), onReverted, (failure) => {
              if (failure.code === REFUSED) {
                onEdited();
              }
            });
          }}
        >
          {t("import.revert_yes")}
        </Button>
      )}
    >
      <Alert testId={FAILURE} failure={writing.failure} />
    </Dialog>
  );
}

/** The engine does not name the lines that were changed, so the dialog leads to the ones of these days. */
function EditedQuestion({ row, actions, onReverted, onClose, onNavigate }: RevertProps) {
  const { t } = useTranslation();
  const writing = useAction();
  return (
    <Dialog
      testId={EDITED}
      title={t("import.edited_title")}
      description={t("import.edited_text", { name: row.fileName })}
      first="cancel"
      cancelTestId={CANCEL}
      busy={writing.busy}
      onClose={onClose}
      actions={(
        <Button variant="danger" testId={CONFIRM} busy={writing.busy} onClick={() => { writing.run(() => actions.revert(row.id, true), onReverted); }}>
          {t("import.edited_yes")}
        </Button>
      )}
    >
      <ButtonLink variant="quiet" href={linesHref(row)} onNavigate={onNavigate}>{t("import.see_lines")}</ButtonLink>
      <Alert testId={FAILURE} failure={writing.failure} />
    </Dialog>
  );
}
