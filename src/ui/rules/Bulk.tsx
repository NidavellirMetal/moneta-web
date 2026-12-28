import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { RulesActions } from "../../api/rules.ts";
import type { RuleGroup, RuleRow } from "../../domain/rules.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import type { Selection } from "../kit/look.ts";
import { useToast } from "../kit/Toast.tsx";
import { PickField } from "../PickField.tsx";
import { Alert } from "../Remote.tsx";
import { useAction } from "../remote.ts";
import type { Writes } from "./useRowActs.ts";

const BAR = "rules-bulk";
const MOVE = "rules-move";
const ARCHIVE = "rules-archive";
const ERROR = "rules-archive-error";

/** The rules that are ticked and on the screen. An archived rule cannot change this way. */
export function useSelection(rows: readonly RuleRow[]) {
  const { t } = useTranslation();
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const chosen = rows.filter((rule) => ids.has(rule.id) && !rule.archived);
  const box: Selection<RuleRow> = {
    selected: new Set(chosen.map((rule) => rule.id)),
    onChange: setIds,
    label: (rule) => t("rule.pick", { name: rule.name }),
    can: (rule) => !rule.archived,
  };
  return { box, chosen, clear: () => { setIds(new Set()); } };
}

/** Under the table: how many rules are ticked, and what can change on all of them. */
export function BulkBar({ rows, groups, writes, onArchive, onClear }: {
  readonly rows: readonly RuleRow[];
  readonly groups: readonly RuleGroup[];
  readonly writes: Writes;
  readonly onArchive: () => void;
  readonly onClear: () => void;
}) {
  const { t } = useTranslation();
  const [moving, setMoving] = useState(false);
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className="bulk-bar" role="group" aria-label={t("rule.bulk")} data-testid={BAR}>
      <p role="status">{t("rule.selected", { count: rows.length })}</p>
      <Button busy={writes.busy} onClick={() => { writes.bulk("enable", rows); }}>{t("rule.enable")}</Button>
      <Button busy={writes.busy} onClick={() => { writes.bulk("disable", rows); }}>{t("rule.disable")}</Button>
      {groups.length === 0 ? null : <Button onClick={() => { setMoving(true); }}>{t("rule.to_group")}</Button>}
      <Button onClick={onArchive}>{t("rule.archive")}</Button>
      <Button variant="quiet" onClick={onClear}>{t("rule.clear_selection")}</Button>
      {moving ? <MoveDialog count={rows.length} groups={groups} onClose={() => { setMoving(false); }} onMove={(groupId) => { setMoving(false); writes.bulk("move", rows, groupId); }} /> : null}
    </div>
  );
}

function MoveDialog({ count, groups, onClose, onMove }: {
  readonly count: number;
  readonly groups: readonly RuleGroup[];
  readonly onClose: () => void;
  readonly onMove: (groupId: string) => void;
}) {
  const { t } = useTranslation();
  const [groupId, setGroupId] = useState("");
  return (
    <Dialog
      title={t("rule.to_group")}
      description={t("rule.selected", { count })}
      testId={MOVE}
      onClose={onClose}
      onSubmit={() => {
        if (groupId !== "") {
          onMove(groupId);
        }
      }}
      actions={<Button type="submit" variant="primary" blocked={groupId === "" ? t("rule.group_first") : null}>{t("rule.move")}</Button>}
    >
      <PickField label={t("rule.group")} value={groupId} options={groups} empty={t("txn.choose")} onPick={setGroupId} />
    </Dialog>
  );
}

/** An archived rule stops at once and can come back, but it loses its place in the order. */
export function ArchiveDialog({ rows, actions, onClose, onDone }: {
  readonly rows: readonly RuleRow[];
  readonly actions: Pick<RulesActions, "bulk">;
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const writing = useAction();
  const count = rows.length;
  return (
    <Dialog
      title={t("rule.archive_title", { count, name: rows[0]?.name })}
      description={t("rule.archive_text", { count })}
      first="cancel"
      busy={writing.busy}
      testId={ARCHIVE}
      onClose={onClose}
      actions={(
        <Button
          variant="danger"
          busy={writing.busy}
          onClick={() => {
            writing.run(() => actions.bulk("archive", rows.map((rule) => rule.id), ""), () => {
              toast({ text: t("rule.archived_count", { count }) });
              onDone();
            });
          }}
        >
          {t("rule.archive")}
        </Button>
      )}
    >
      <Alert testId={ERROR} failure={writing.failure} />
    </Dialog>
  );
}
