import { useTranslation } from "react-i18next";

import type { Failure } from "../../api/outcome.ts";
import { formatMinor } from "../../domain/format.ts";
import type { ScopeTotal } from "../../domain/split.ts";
import type { TxnCatalog } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { choiceName } from "./labels.ts";

const DIALOG = "txn-scope-move";
const CONFIRM = "txn-scope-confirm";

/** Money that moves to another scope changes who paid what, so the person sees it first. */
export function ScopeDialog({ before, after, count, totalMinor, catalog, busy, failure, onCancel, onConfirm }: {
  readonly before: readonly ScopeTotal[];
  readonly after: readonly ScopeTotal[];
  /** The lines that change. */
  readonly count: number;
  readonly totalMinor: number;
  readonly catalog: TxnCatalog;
  readonly busy: boolean;
  readonly failure: Failure | null;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const nameOf = (row: ScopeTotal) => choiceName(catalog.scopes, row.scopeId, locale);
  const [from] = before;
  const [to] = after;
  const simple = before.length === 1 && after.length === 1 && from !== undefined && to !== undefined;
  const sides = [{ title: t("txn.scope_before"), rows: before }, { title: t("txn.scope_after"), rows: after }];
  const lines = `${t("txn.total", { count })}, ${formatMinor(totalMinor, locale, { signed: true })}`;
  return (
    <Dialog
      title={t("txn.scope_title")}
      description={simple ? `${t("txn.scope_move", { from: nameOf(from), to: nameOf(to) })} ${lines}` : lines}
      testId={DIALOG}
      busy={busy}
      onClose={onCancel}
      actions={<Button variant="primary" testId={CONFIRM} busy={busy} onClick={onConfirm}>{t("txn.scope_confirm")}</Button>}
    >
      {simple ? null : sides.map((side) => (
        <div key={side.title} className="scope-side">
          <h3>{side.title}</h3>
          <ul className="lines">
            {side.rows.map((row) => <li key={row.scopeId}><span className="lines-main">{nameOf(row)}</span><MoneyCell minor={row.totalMinor} /></li>)}
          </ul>
        </div>
      ))}
      <Alert failure={failure} />
    </Dialog>
  );
}
