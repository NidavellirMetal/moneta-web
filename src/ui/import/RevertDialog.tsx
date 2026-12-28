import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import { EVERY_LINE, lineHref } from "../../domain/filters.ts";
import { formatDay, formatMinor } from "../../domain/format.ts";
import { editedLines, type EditedLines, type ImportRow, type Reverted } from "../../domain/importRead.ts";
import { linesHref } from "../../domain/importWizard.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const DIALOG = "import-revert";
const EDITED = "import-revert-edited";
const FAILURE = "import-revert-failure";
const CONFIRM = "import-revert-confirm";
const CANCEL = "import-revert-cancel";
const LINES = "import-revert-lines";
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
 * changed after it was registered the engine refuses and names it, and a second
 * question asks.
 */
export function RevertDialog(props: RevertProps) {
  const [edited, setEdited] = useState<EditedLines | null>(null);
  return edited === null ? <FirstQuestion key={DIALOG} {...props} onEdited={setEdited} /> : <EditedQuestion key={EDITED} {...props} edited={edited} />;
}

function FirstQuestion({ row, actions, onReverted, onClose, onEdited }: RevertProps & { readonly onEdited: (edited: EditedLines) => void }) {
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
                onEdited(editedLines(failure.body));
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

/** The lines that were changed, each with a link. The engine names the first fifty, so another link leads to all of the import. */
function EditedQuestion({ row, actions, onReverted, onClose, onNavigate, edited }: RevertProps & { readonly edited: EditedLines }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const more = edited.count - edited.lines.length;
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
      {edited.lines.length === 0 ? null : (
        <RowList
          testId={LINES}
          label={t("import.edited_lines")}
          rows={edited.lines}
          rowId={(line) => line.id}
          rowHref={(line) => lineHref(line.id, { ...EVERY_LINE, import: row.id })}
          face={(line) => ({ title: line.description, detail: formatDay(line.day, locale), end: formatMinor(line.amountMinor, locale, { signed: true }) })}
          onNavigate={onNavigate}
        />
      )}
      {more > 0 ? <p className="muted">{t("import.edited_more", { count: more })}</p> : null}
      <ButtonLink variant="quiet" href={linesHref(row)} onNavigate={onNavigate}>{t("import.see_lines")}</ButtonLink>
      <Alert testId={FAILURE} failure={writing.failure} />
    </Dialog>
  );
}
