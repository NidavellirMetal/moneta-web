import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { StatementActions } from "../../api/statements.ts";
import { EVERY_LINE, lineHref } from "../../domain/filters.ts";
import { formatDay, formatMinor } from "../../domain/format.ts";
import type { StatementDetail, StatementLine } from "../../domain/statements.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { Notice } from "../kit/Notice.tsx";
import { RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Debit } from "./Debit.tsx";
import { StatusBadge } from "./StatusBadge.tsx";

const STATEMENT = "statement";
const FACTS = "statement-facts";
const LINES = "statement-lines";
const PENDING = "statement-pending";
const BACK = "statement-back";

/** One statement: what it prints, the bank line that pays it, and its registered lines. */
export function Statement({ id, back, actions, onNavigate }: {
  readonly id: string;
  /** The list that this page was opened from. */
  readonly back: string;
  readonly actions: StatementActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.detail(id), [actions, id]));
  const what = t("statements.one");
  const statement = loaded.value;
  return (
    <>
      <div className="actions"><ButtonLink href={back} testId={BACK} onNavigate={onNavigate}>{t("statements.back")}</ButtonLink></div>
      {statement === null
        ? <Waiting prefix={STATEMENT} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={STATEMENT} what={what} load={loaded} />
            <Pending statement={statement} onNavigate={onNavigate} />
            <Facts statement={statement} />
            <Debit statement={statement} actions={actions} onPaid={loaded.replace} onUnpaid={loaded.reload} onNavigate={onNavigate} />
            <Printed lines={statement.lines} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

function Pending({ statement, onNavigate }: { readonly statement: StatementDetail; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { pendingCount: count, pendingMinor, batchId } = statement;
  const href = `/review?${new URLSearchParams({ batch: batchId }).toString()}`;
  return (
    <Notice tone="warn" testId={PENDING} action={<ButtonLink href={href} onNavigate={onNavigate}>{t("dash.review", { count })}</ButtonLink>}>
      {count === 0 ? null : t("statements.pending", { count, amount: formatMinor(pendingMinor, locale) })}
    </Notice>
  );
}

function Facts({ statement }: { readonly statement: StatementDetail }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const amounts = [
    { id: "previous", label: t("statements.previous"), minor: statement.previousMinor },
    { id: "purchases", label: t("statements.purchases"), minor: statement.purchasesMinor },
    { id: "payments", label: t("statements.payments"), minor: statement.paymentsMinor },
    { id: "balance", label: t("statements.balance"), minor: statement.newMinor },
    { id: "debited", label: t("statements.debited"), minor: statement.debitedMinor },
    { id: "cashback", label: t("statements.cashback"), minor: statement.cashbackMinor },
  ];
  const title = t("statements.days", { from: formatDay(statement.from, locale), to: formatDay(statement.to, locale) });
  return (
    <Card title={title} testId={FACTS} actions={<StatusBadge statement={statement} />}>
      <p>{[statement.accountName, statement.due === "" ? "" : t("statements.due", { day: formatDay(statement.due, locale) })].filter((part) => part !== "").join(" · ")}</p>
      <dl className="period-figures">
        {amounts.map(({ id, label, minor }) => <div key={id} className="period-figure"><dt>{label}</dt><dd><MoneyCell minor={minor} plain /></dd></div>)}
      </dl>
      {statement.linesDifferenceMinor === 0 || statement.pendingCount > 0 ? null : <p>{t("statements.gap", { amount: formatMinor(Math.abs(statement.linesDifferenceMinor), locale) })}</p>}
    </Card>
  );
}

function Printed({ lines, onNavigate }: { readonly lines: readonly StatementLine[]; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const href = (row: StatementLine) => lineHref(row.id, EVERY_LINE);
  const back = lines.some((line) => line.cashbackMinor !== null);
  const columns: readonly Column<StatementLine>[] = [
    { id: "date", header: t("statements.date"), cell: (row) => formatDay(row.date, locale) },
    { id: "text", header: t("statements.text"), main: true, cell: (row) => row.description },
    { id: "amount", header: t("statements.amount"), align: "end", cell: (row) => <MoneyCell minor={row.amountMinor} /> },
    ...(back ? [{ id: "cashback", header: t("statements.cashback"), align: "end" as const, cell: (row: StatementLine) => <MoneyCell minor={row.cashbackMinor} plain /> }] : []),
  ];
  return (
    <Card title={t("statements.registered")} testId={LINES}>
      {lines.length === 0 ? <p>{t("statements.no_lines")}</p> : wide
        ? <DataTable caption={t("statements.registered")} columns={columns} rows={lines} rowId={(row) => row.id} rowHref={href} onNavigate={onNavigate} />
        : (
          <RowList
            label={t("statements.registered")}
            rows={lines}
            rowId={(row) => row.id}
            rowHref={href}
            groupBy={(row) => formatDay(row.date, locale)}
            face={(row) => ({ title: row.description, end: <MoneyCell minor={row.amountMinor} /> })}
            onNavigate={onNavigate}
          />
        )}
    </Card>
  );
}
