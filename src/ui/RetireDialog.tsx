import { useState } from "react";

import type { Failure } from "../api/outcome.ts";
import { ruleNames } from "../domain/taxonomy.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { useToast } from "./kit/Toast.tsx";
import { useAction } from "./remote.ts";
import { Alert } from "./Remote.tsx";

const IN_USE = "referenced_by_rules";

/** Take away something that a rule can use. The person then sees which rules, and may turn them off. */
export function RetireDialog({ title, description, testId, act, actWithRules, using, done, onRetire, onRetired, onClose }: {
  readonly title: string;
  readonly description: string;
  readonly testId: string;
  /** The text of the button. */
  readonly act: string;
  /** The text of the button once the rules are named. */
  readonly actWithRules: string;
  /** What stands before the names of the rules. */
  readonly using: string;
  readonly done: string;
  readonly onRetire: (disableRules: boolean) => Promise<Failure | null>;
  readonly onRetired: () => void;
  readonly onClose: () => void;
}) {
  const toast = useToast();
  const retiring = useAction();
  const [rules, setRules] = useState<readonly string[] | null>(null);
  const retire = () => {
    retiring.run(() => onRetire(rules !== null), () => {
      toast({ text: done });
      onClose();
      onRetired();
    }, (failure) => { setRules(failure.code === IN_USE ? ruleNames(failure.body) : rules); });
  };
  return (
    <Dialog
      title={title}
      description={description}
      testId={testId}
      first="cancel"
      busy={retiring.busy}
      onClose={onClose}
      actions={<Button variant="danger" busy={retiring.busy} onClick={retire}>{rules === null ? act : actWithRules}</Button>}
    >
      {rules === null ? null : (
        <>
          <p>{using}</p>
          <ul>{rules.map((name) => <li key={name}>{name}</li>)}</ul>
        </>
      )}
      <Alert failure={retiring.failure?.code === IN_USE ? null : retiring.failure} />
    </Dialog>
  );
}
