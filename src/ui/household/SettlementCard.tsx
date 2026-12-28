import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { HouseholdActions, JointPage } from "../../api/household.ts";
import { formatDay, formatMinor } from "../../domain/format.ts";
import { adjustedMinor, type Adjustment, type Settlement } from "../../domain/household.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { AdjustmentDialog } from "./AdjustmentDialog.tsx";

const SETTLEMENT = "joint-settlement";
const SENTENCE = "joint-transfer";
const TERMS = "joint-terms";
const ADJUSTMENTS = "joint-adjustments";
const ADD = "joint-adjust";
const REMOVING = "joint-removing";

interface Part {
  readonly page: JointPage;
  readonly actions: HouseholdActions;
  /** The last day that the figure counts. */
  readonly last: string;
  readonly today: string;
  readonly onChanged: () => void;
}

/** Who transfers how much, how it is made up, and what was agreed outside the ledger. */
export function SettlementCard(props: Part) {
  const { t } = useTranslation();
  const { settlement, pendingCount } = props.page.report;
  const provisional = settlement !== null && pendingCount > 0 ? <Badge tone="warn">{t("dash.provisional")}</Badge> : null;
  return (
    <Card title={t("joint.settlement")} actions={provisional} testId={SETTLEMENT}>
      {settlement === null ? <p>{t("dash.transfer_missing")}</p> : <Settled {...props} settlement={settlement} />}
    </Card>
  );
}

function Settled({ page, actions, last, today, onChanged, settlement }: Part & { readonly settlement: Settlement }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [adding, setAdding] = useState(false);
  const adjusted = adjustedMinor(page.adjustments, settlement, last);
  const until = last >= today ? t("joint.until_today") : t("joint.until", { day: formatDay(last, locale, "long") });
  return (
    <>
      <p className="lead" data-testid={SENTENCE}>{useSentence(settlement)}</p>
      <p className="muted" data-testid={TERMS}>
        {adjusted === 0 ? until : `${until} ${t("joint.terms", {
          lines: formatMinor(settlement.transferMinor - adjusted, locale),
          adjusted: formatMinor(adjusted, locale),
          name: settlement.payer.name,
        })}`}
      </p>
      <Adjustments rows={page.adjustments} settlement={settlement} actions={actions} onChanged={onChanged} />
      <div className="actions"><Button testId={ADD} onClick={() => { setAdding(true); }}>{t("joint.add")}</Button></div>
      {adding ? <AdjustmentDialog settlement={settlement} today={today} onSave={actions.addAdjustment} onSaved={onChanged} onClose={() => { setAdding(false); }} /> : null}
    </>
  );
}

/** A positive figure is what the partner owes the payer. */
function useSentence({ payer, partner, transferMinor }: Settlement): string {
  const { t } = useTranslation();
  const locale = useLocale();
  if (transferMinor === 0) {
    return t("joint.even");
  }
  const [from, to] = transferMinor > 0 ? [partner, payer] : [payer, partner];
  return t("joint.owes", { from: from.name, to: to.name, amount: formatMinor(Math.abs(transferMinor), locale) });
}

function Adjustments({ rows, settlement, actions, onChanged }: {
  readonly rows: readonly Adjustment[];
  readonly settlement: Settlement;
  readonly actions: HouseholdActions;
  readonly onChanged: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [removing, setRemoving] = useState<Adjustment | null>(null);
  const nameOf = (id: string) => [settlement.payer, settlement.partner].find((party) => party.id === id)?.name ?? t("joint.someone");
  if (rows.length === 0) {
    return null;
  }
  return (
    <>
      <h3>{t("joint.adjustments")}</h3>
      <ul className="lines" data-testid={ADJUSTMENTS}>
        {rows.map((row) => (
          <li key={row.id}>
            <span className="lines-main">
              <span>{row.label}</span>
              <span className="muted">{`${formatDay(row.date, locale)} · ${t("joint.debt", { from: nameOf(row.payerId), to: nameOf(row.payeeId) })}`}</span>
            </span>
            <MoneyCell minor={row.amountMinor} plain />
            <Button variant="quiet" aria-label={t("joint.remove_name", { name: row.label })} onClick={() => { setRemoving(row); }}>{t("joint.remove")}</Button>
          </li>
        ))}
      </ul>
      {removing === null ? null : <RemoveDialog row={removing} onRemove={actions.removeAdjustment} onRemoved={onChanged} onClose={() => { setRemoving(null); }} />}
    </>
  );
}

function RemoveDialog({ row, onRemove, onRemoved, onClose }: {
  readonly row: Adjustment;
  readonly onRemove: HouseholdActions["removeAdjustment"];
  readonly onRemoved: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const action = useAction(row.id);
  const remove = () => {
    action.run(() => onRemove(row.id), () => {
      onClose();
      onRemoved();
      toast({ text: t("joint.removed") });
    });
  };
  return (
    <Dialog
      title={t("joint.remove_name", { name: row.label })}
      description={t("joint.remove_text", { amount: formatMinor(row.amountMinor, locale) })}
      testId={REMOVING}
      first="cancel"
      busy={action.busy}
      onClose={onClose}
      actions={<Button variant="danger" busy={action.busy} onClick={remove}>{t("joint.remove")}</Button>}
    >
      <Alert failure={action.failure} />
    </Dialog>
  );
}
