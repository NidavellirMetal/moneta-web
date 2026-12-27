import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Dashboard } from "../domain/dashboard.ts";
import { cashHref } from "../domain/extra.ts";
import { formatInstant, formatMinor, formatMonth, formatRate } from "../domain/format.ts";
import { jointHref, type ReportWindow } from "../domain/household.ts";
import { reviewHref } from "../domain/importWizard.ts";
import { monthDays } from "../domain/period.ts";
import { Badge } from "./kit/Badge.tsx";
import { ButtonLink } from "./kit/Button.tsx";
import { Card } from "./kit/Card.tsx";
import type { BadgeTone, RowFace } from "./kit/look.ts";
import { MoneyCell } from "./kit/MoneyCell.tsx";
import { RowList } from "./kit/RowList.tsx";
import { useLocale } from "./kit/useLocale.ts";

const TRANSFER = "dash-transfer";
const CASH = "dash-cash";
const IMPORTS = "dash-imports";
const MERCHANTS = "dash-merchants";
const HISTORY = "/import/history";

interface Part {
  readonly board: Dashboard;
  readonly onNavigate: (path: string) => void;
}

/** One figure of the month. */
type StatId = "income" | "expenses" | "savings" | "invested" | "cashback";

const STAT_TEXT = {
  income: "dash.income",
  expenses: "dash.expenses",
  savings: "dash.savings",
  invested: "dash.invested",
  cashback: "dash.cashback",
} as const;

/** The figures of the month. On a phone the first one is the largest. */
export function Stats({ board, shown }: { readonly board: Dashboard; readonly shown: readonly StatId[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <dl className="stats">
      {shown.map((id) => (
        <div key={id} className="stat">
          <dt>{t(STAT_TEXT[id])}</dt>
          <dd><StatValue id={id} board={board} /></dd>
          {id === "savings" && board.incomeMinor > 0
            ? <dd className="stat-detail" data-testid="dash-rate">{t("dash.rate", { rate: formatRate(board.savingsRateBp, locale) })}</dd>
            : null}
        </div>
      ))}
    </dl>
  );
}

/** Invested money and cashback have no sign: their names say what they are. */
function StatValue({ id, board }: { readonly id: StatId; readonly board: Dashboard }) {
  const minor = {
    income: board.incomeMinor,
    expenses: board.expensesMinor,
    savings: board.savingsMinor,
    invested: board.investedMinor,
    cashback: board.cashbackMinor,
  }[id];
  return <MoneyCell testId={`dash-${id}`} minor={minor} plain={id === "invested" || id === "cashback"} />;
}

/** What the transfer says. The engine gives a signed number without names, so the text has no names. */
function useTransfer({ transferMinor, month, pendingCount }: Dashboard) {
  const { t } = useTranslation();
  const locale = useLocale();
  const owed = t("dash.transfer_amount", { amount: formatMinor(Math.abs(transferMinor ?? 0), locale) });
  const known = transferMinor === 0 ? t("dash.transfer_none") : owed;
  return {
    text: transferMinor === null ? t("dash.transfer_missing") : known,
    until: transferMinor === null ? null : t("dash.transfer_until", { month: formatMonth(month, locale) }),
    provisional: transferMinor !== null && pendingCount > 0 ? <Badge tone="warn">{t("dash.provisional")}</Badge> : null,
    href: jointHref(yearOf(month)),
  };
}

/** The year that holds the month, as the joint report shows it. */
function yearOf(month: string): ReportWindow {
  const year = month.slice(0, 4);
  return { from: `${year}-01-01`, to: `${year}-12-31`, group: "month" };
}

/** Who owes what between the two adults, beside the charts. */
export function TransferCard({ board, onNavigate }: Part) {
  const { t } = useTranslation();
  const { text, until, provisional, href } = useTransfer(board);
  return (
    <Card title={t("nav.joint")} actions={provisional} testId={TRANSFER}>
      <Said text={text} detail={until}>
        <ButtonLink href={href} onNavigate={onNavigate}>{t("dash.transfer_open")}</ButtonLink>
      </Said>
    </Card>
  );
}

/** The same on a phone, as one line that opens the joint account. */
export function TransferLine({ board, onNavigate }: Part) {
  const { t } = useTranslation();
  const { text, until, provisional, href } = useTransfer(board);
  return (
    <RowList
      label={t("nav.joint")}
      rows={[text]}
      rowId={() => TRANSFER}
      rowHref={() => href}
      face={(title) => ({ title, end: provisional ?? undefined, detail: [t("nav.joint"), until ?? ""].filter((part) => part !== "").join(" · ") })}
      testId={TRANSFER}
      onNavigate={onNavigate}
    />
  );
}

/** Cash that was withdrawn and that no line explains. */
export function CashCard({ board, onNavigate }: Part) {
  const { t } = useTranslation();
  const locale = useLocale();
  const amount = formatMinor(Math.abs(board.unexplainedMinor), locale);
  const some = board.unexplainedMinor > 0 ? t("dash.cash_left", { amount }) : t("dash.cash_over", { amount });
  return (
    <Card title={t("nav.cash")} testId={CASH}>
      <Said text={board.unexplainedMinor === 0 ? t("dash.cash_none") : some}>
        <ButtonLink href={cashHref({ ...monthDays(board.month), group: "month" })} onNavigate={onNavigate}>{t("dash.cash_open")}</ButtonLink>
      </Said>
    </Card>
  );
}

function Said({ text, detail = null, children }: { readonly text: string; readonly detail?: string | null; readonly children: ReactNode }) {
  return (
    <div className="said">
      <p className="said-main">{text}</p>
      {detail === null ? null : <p className="said-detail">{detail}</p>}
      {children}
    </div>
  );
}

const STATUS = new Map<string, { readonly key: "dash.status_open" | "dash.status_done" | "dash.status_reverted"; readonly tone: BadgeTone }>([
  ["open", { key: "dash.status_open", tone: "warn" }],
  ["done", { key: "dash.status_done", tone: "ok" }],
  ["reverted", { key: "dash.status_reverted", tone: "neutral" }],
]);

/** The last files. One with open lines leads to them, and another one to the history. */
export function ImportsCard({ board, onNavigate }: Part) {
  const { t } = useTranslation();
  const locale = useLocale();
  const face = (row: Dashboard["imports"][number]): RowFace => {
    const status = STATUS.get(row.status);
    return { title: formatInstant(row.createdAt, locale), end: <Badge tone={status?.tone}>{status === undefined ? row.status : t(status.key)}</Badge> };
  };
  return (
    <Card title={t("dash.imports")} testId={IMPORTS}>
      {board.imports.length === 0 ? <p>{t("dash.no_imports")}</p> : (
        <RowList
          label={t("dash.imports")}
          rows={board.imports}
          rowId={(row) => row.id}
          rowHref={(row) => row.status === "open" ? reviewHref(row.id) : HISTORY}
          face={face}
          onNavigate={onNavigate}
        />
      )}
    </Card>
  );
}

/** Where most of the money went. The engine sends five. */
export function MerchantsCard({ board }: { readonly board: Dashboard }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <Card title={t("dash.merchants")} testId={MERCHANTS}>
      {board.merchants.length === 0 ? <p>{t("dash.no_expenses", { month: formatMonth(board.month, locale) })}</p> : (
        <RowList
          label={t("dash.merchants")}
          rows={board.merchants}
          rowId={(row) => row.merchantKey}
          face={(row) => ({ title: row.merchantKey, end: <MoneyCell minor={-row.amountMinor} /> })}
        />
      )}
    </Card>
  );
}
