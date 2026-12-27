import { useState } from "react";
import { useTranslation } from "react-i18next";

import { MOST_LINES } from "../../domain/bulk.ts";
import type { LineFilter } from "../../domain/filters.ts";
import { formatMinor } from "../../domain/format.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import type { Selection } from "../kit/look.ts";
import { useLocale } from "../kit/useLocale.ts";
import type { LabelKind } from "./LabelDialog.tsx";

/** What a person can do to the ticked lines. */
export type LineEdit = LabelKind | "cut";

const BAR = "txn-bulk";
const PICK = "txn-pick";
const MENU = "txn-bulk-menu";

const NOBODY: ReadonlySet<string> = new Set();

type OnEdit = (kind: LineEdit, rows: readonly TxnRow[]) => void;

/** The lines that are ticked. Other filters start with none, because a line out of sight must not change. */
export function useSelection(rows: readonly TxnRow[], filter: LineFilter) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [held, setHeld] = useState({ filter, ids: NOBODY });
  const selected = held.filter === filter ? held.ids : NOBODY;
  const change = (ids: ReadonlySet<string>) => { setHeld({ filter, ids }); };
  const box: Selection<TxnRow> = {
    selected,
    onChange: change,
    label: (row) => t("txn.select_line", { line: row.description, amount: formatMinor(row.amountMinor, locale) }),
  };
  return { box, chosen: rows.filter((row) => selected.has(row.id)), clear: () => { change(NOBODY); } };
}

/** Under a wide table: how many lines are ticked, and what can change on all of them. */
export function BulkBar({ chosen, onClear, onEdit }: {
  readonly chosen: readonly TxnRow[];
  readonly onClear: () => void;
  readonly onEdit: OnEdit;
}) {
  const { t } = useTranslation();
  return chosen.length === 0 ? null : (
    <div className="bulk-bar" role="group" aria-label={t("txn.bulk")} data-testid={BAR}>
      <p role="status">{t("txn.selected", { count: chosen.length })}</p>
      <Actions chosen={chosen} onEdit={onEdit} />
      <Button variant="quiet" onClick={onClear}>{t("txn.clear_selection")}</Button>
    </div>
  );
}

/** Under a phone list the changes wait in a dialog, because four buttons would cover the lines. */
export function PhoneBar({ chosen, onEdit }: { readonly chosen: readonly TxnRow[]; readonly onEdit: OnEdit }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className="bulk-bar" role="group" aria-label={t("txn.bulk")} data-testid={BAR}>
      <p role="status">{t("txn.selected", { count: chosen.length })}</p>
      <Button variant="primary" blocked={chosen.length === 0 ? t("txn.select_first") : null} onClick={() => { setOpen(true); }}>{t("txn.change")}</Button>
      {open ? (
        <Dialog title={t("txn.selected", { count: chosen.length })} testId={MENU} onClose={() => { setOpen(false); }}>
          <Actions chosen={chosen} onEdit={(kind, rows) => { setOpen(false); onEdit(kind, rows); }} />
        </Dialog>
      ) : null}
    </div>
  );
}

/** On a phone a line is a link, so the boxes come with this button and go with it. */
export function PickButton({ picking, onPick }: { readonly picking: boolean; readonly onPick: (picking: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="txn-tools">
      <Button testId={PICK} onClick={() => { onPick(!picking); }}>{picking ? t("txn.select_stop") : t("txn.select")}</Button>
    </div>
  );
}

function Actions({ chosen, onEdit }: { readonly chosen: readonly TxnRow[]; readonly onEdit: OnEdit }) {
  const { t } = useTranslation();
  if (chosen.length > MOST_LINES) {
    return <p>{t("txn.select_most", { most: MOST_LINES })}</p>;
  }
  return (
    <>
      <Button onClick={() => { onEdit("category", chosen); }}>{t("txn.category")}</Button>
      <Button onClick={() => { onEdit("scope", chosen); }}>{t("txn.scope")}</Button>
      <Button onClick={() => { onEdit("tags", chosen); }}>{t("txn.tags")}</Button>
      <Button onClick={() => { onEdit("cut", chosen); }}>{t("txn.template_apply")}</Button>
    </>
  );
}
