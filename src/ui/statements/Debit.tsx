import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { StatementActions } from "../../api/statements.ts";
import { EVERY_LINE, lineHref, type LineQuery } from "../../domain/filters.ts";
import { formatDay, formatMinor } from "../../domain/format.ts";
import type { StatementDetail } from "../../domain/statements.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { openLink } from "../kit/links.ts";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { LinePicker } from "../txn/LinePicker.tsx";

const DEBIT = "statement-debit";
const CHOOSE = "statement-debit-choose";
const FORM = "statement-debit-form";
const SAVE = "statement-debit-save";
const REMOVE = "statement-debit-remove";
const REMOVING = "statement-debit-removing";
const FOUND = "statement-debit-found";

interface DebitProps {
  readonly statement: StatementDetail;
  readonly actions: StatementActions;
  readonly onPaid: (statement: StatementDetail) => void;
  readonly onUnpaid: () => void;
  readonly onNavigate: (path: string) => void;
}

/** The bank line that pays the statement. The engine finds it by itself, and a person can correct it. */
export function Debit(props: DebitProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { statement, onNavigate } = props;
  const { debit } = statement;
  const [open, setOpen] = useState<"choose" | "remove" | null>(null);
  const close = () => { setOpen(null); };
  return (
    <Card
      title={t("statements.debit")}
      testId={DEBIT}
      actions={(
        <>
          <Button testId={CHOOSE} onClick={() => { setOpen("choose"); }}>{t(debit === null ? "statements.choose_debit" : "statements.change_debit")}</Button>
          {debit === null ? null : <Button variant="quiet" testId={REMOVE} onClick={() => { setOpen("remove"); }}>{t("statements.remove_debit")}</Button>}
        </>
      )}
    >
      {debit === null ? <p>{t("statements.no_debit")}</p> : (
        <p>
          <a href={lineHref(debit.id, EVERY_LINE)} onClick={openLink(onNavigate)}>
            {[formatDay(debit.date, locale), debit.merchant, formatMinor(debit.amountMinor, locale)].join(" · ")}
          </a>
          {" "}
          <span className="muted">{debit.accountName}</span>
        </p>
      )}
      {open === "choose" ? <ChooseDialog {...props} onClose={close} /> : null}
      {open === "remove" ? <RemoveDialog {...props} onClose={close} /> : null}
    </Card>
  );
}

function ChooseDialog({ statement, actions, onPaid, onClose }: DebitProps & { readonly onClose: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const [chosen, setChosen] = useState("");
  const saving = useAction(statement.id);
  const { debits } = actions;
  const lines = useCallback((query: LineQuery) => debits(query, statement.debitedMinor), [debits, statement.debitedMinor]);
  const save = () => {
    saving.run(() => actions.pay(statement.id, chosen), (next) => {
      onClose();
      toast({ text: t("statements.debit_saved") });
      onPaid(next);
    });
  };
  return (
    <Dialog
      title={t("statements.choose_debit")}
      description={t("statements.choose_text", { amount: formatMinor(statement.debitedMinor, locale) })}
      testId={FORM}
      busy={saving.busy}
      onClose={onClose}
      actions={<Button variant="primary" testId={SAVE} busy={saving.busy} blocked={chosen === "" ? t("txn.link_line_first") : null} onClick={save}>{t("statements.save_debit")}</Button>}
    >
      <LinePicker
        name={FOUND}
        day={statement.due || statement.to}
        arrange={(rows) => likely(rows, statement)}
        lines={lines}
        chosen={chosen}
        onChoose={setChosen}
      />
      <Alert failure={saving.failure} />
    </Dialog>
  );
}

/** The line with the nearest amount comes first. */
function likely(rows: readonly TxnRow[], { debitedMinor }: StatementDetail): readonly TxnRow[] {
  const gap = (row: TxnRow) => Math.abs(Math.abs(row.amountMinor) - debitedMinor);
  return [...rows].sort((a, b) => gap(a) - gap(b));
}

function RemoveDialog({ statement, actions, onUnpaid, onClose }: DebitProps & { readonly onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const removing = useAction(statement.id);
  const remove = () => {
    removing.run(() => actions.unpay(statement.id), () => {
      onClose();
      toast({ text: t("statements.debit_removed") });
      onUnpaid();
    });
  };
  return (
    <Dialog
      title={t("statements.remove_debit")}
      description={t("statements.remove_text")}
      testId={REMOVING}
      first="cancel"
      busy={removing.busy}
      onClose={onClose}
      actions={<Button variant="danger" busy={removing.busy} onClick={remove}>{t("statements.remove_debit")}</Button>}
    >
      <Alert failure={removing.failure} />
    </Dialog>
  );
}
