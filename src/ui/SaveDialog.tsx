import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Failure } from "../api/outcome.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { useToast } from "./kit/Toast.tsx";
import { useAction } from "./remote.ts";
import { Alert } from "./Remote.tsx";
import { useMissing } from "./useMissing.ts";

/**
 * A form over the page that saves one thing. While `body` is null something is
 * missing: the save button then shows the errors and moves to the first one.
 */
export function SaveDialog<Body>({ title, description, testId, dirty, body, done, onSave, onSaved, onClose, children }: {
  readonly title: string;
  readonly description?: string | undefined;
  /** The save button gets it with `-save` behind. */
  readonly testId: string;
  readonly dirty: boolean;
  readonly body: Body | null;
  /** What the message says after it is saved. */
  readonly done: string;
  readonly onSave: (body: Body) => Promise<Failure | null>;
  /** It gets what was saved. */
  readonly onSaved: (body: Body) => void;
  readonly onClose: () => void;
  /** `need` is the error of a field that is empty, once the person tried to save. */
  readonly children: (need: (empty: boolean, text?: string) => string | null) => ReactNode;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const fields = useRef<HTMLDivElement>(null);
  const action = useAction();
  const attempt = useMissing(fields);
  const need = (empty: boolean, text = t("login.required")) => attempt.tried > 0 && empty ? text : null;
  const save = () => {
    if (attempt.refuse(body === null) || body === null) {
      return;
    }
    action.run(() => onSave(body), () => {
      onClose();
      onSaved(body);
      toast({ text: done });
    });
  };
  return (
    <Dialog
      title={title}
      description={description}
      testId={testId}
      busy={action.busy}
      dirty={dirty}
      onClose={onClose}
      onSubmit={save}
      actions={<Button variant="primary" type="submit" testId={`${testId}-save`} busy={action.busy}>{t("kit.save")}</Button>}
    >
      <div ref={fields} className="dialog-fields">{children(need)}</div>
      <Alert testId={`${testId}-error`} failure={action.failure} />
    </Dialog>
  );
}
