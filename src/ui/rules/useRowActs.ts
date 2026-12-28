import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Failure } from "../../api/outcome.ts";
import type { RulesActions } from "../../api/rules.ts";
import type { BulkOp, RuleRow } from "../../domain/rules.ts";
import { useToast } from "../kit/Toast.tsx";
import { useAction } from "../remote.ts";
import type { RowActs } from "./look.ts";

export interface Writes extends Pick<RowActs, "writing" | "setEnabled" | "duplicate" | "restore"> {
  readonly failure: Failure | null;
  readonly busy: boolean;
  /** Change many rules at once. An archive asks first, so it has its own dialog. */
  readonly bulk: (op: Exclude<BulkOp, "archive">, rows: readonly RuleRow[], groupId?: string) => void;
}

/** The changes of the list that need no question. Each one reads the list again. */
export function useRowActs(actions: RulesActions, onChanged: () => void): Writes {
  const { t } = useTranslation();
  const toast = useToast();
  const writes = useAction();
  const [target, setTarget] = useState<string | null>(null);
  const send = (id: string | null, work: () => Promise<Failure | null>, text: string | null) => {
    setTarget(id);
    writes.run(async () => (await work()) ?? { done: true }, () => {
      if (text !== null) {
        toast({ text });
      }
      onChanged();
    });
  };
  const change = (op: BulkOp, rows: readonly RuleRow[], groupId = "") =>
    async () => {
      const sent = await actions.bulk(op, rows.map((rule) => rule.id), groupId);
      return "updated" in sent ? null : sent;
    };
  return {
    failure: writes.failure,
    busy: writes.busy,
    writing: writes.busy ? target : null,
    setEnabled: (rule, on) => { send(rule.id, change(on ? "enable" : "disable", [rule]), null); },
    duplicate: (rule) => { send(rule.id, () => actions.duplicate(rule.id), t("rule.duplicated", { name: rule.name })); },
    restore: (rule) => { send(rule.id, () => actions.restore(rule.id), t("rule.restored", { name: rule.name })); },
    bulk: (op, rows, groupId) => { send(null, change(op, rows, groupId), t("rule.changed_count", { count: rows.length })); },
  };
}
