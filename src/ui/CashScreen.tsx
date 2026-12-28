import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { ExtraActions } from "../api/extra.ts";
import { cashHref, isoDate, type CashReport } from "../domain/extra.ts";
import { formatDay, formatMinor, formatMonth } from "../domain/format.ts";
import { reportWindow } from "../domain/household.ts";
import { inYear, isYear, periodDays, periodOf } from "../domain/period.ts";
import { CashForm } from "./CashForm.tsx";
import { Badge } from "./kit/Badge.tsx";
import { Card } from "./kit/Card.tsx";
import { DataTable } from "./kit/DataTable.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import type { Column } from "./kit/look.ts";
import { MoneyCell } from "./kit/MoneyCell.tsx";
import { MonthPicker } from "./kit/MonthPicker.tsx";
import { RowList } from "./kit/RowList.tsx";
import { ToggleGroup } from "./kit/Tabs.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { useMedia, WIDE } from "./kit/useMedia.ts";
import { PendingNotice } from "./PendingNotice.tsx";
import { useLoad } from "./remote.ts";
import { Reloaded, Waiting } from "./Remote.tsx";

const CASH = "cash";
const PERIOD = "cash-period";
const SPAN = "cash-span";
const EMPTY = "cash-empty";
const MONTHS = "cash-months";
const LINES = "cash-lines";

type MonthRow = CashReport["months"][number];
type LineRow = CashReport["lines"][number];

/** Where the withdrawn cash went: a form for each expense, the months, and the lines. */
export function CashScreen({ path, actions, onNavigate, now = new Date() }: {
  readonly path: string;
  readonly actions: ExtraActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const asked = reportWindow(path, now);
  /* The page shows one month or one year, and an address with other days opens its year. */
  const period = periodOf(asked.from, asked.to);
  const { from, to } = periodDays(period);
  const read = useCallback(() => actions.loadCashPage({ from, to, group: "month" }), [actions, from, to]);
  /* The page stays while another period loads, so a half-typed expense does too. */
  const loaded = useLoad(read, { keep: true });
  const what = t("cash.what");
  return (
    <>
      <Period value={period} today={isoDate(now)} onNavigate={onNavigate} />
      <PendingNotice prefix={CASH} report={loaded.value?.report ?? null} onNavigate={onNavigate} />
      {loaded.value === null
        ? <Waiting prefix={CASH} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={CASH} what={what} load={loaded} />
            <CashForm catalog={loaded.value.catalog} today={isoDate(now)} onSave={actions.saveCash} onSaved={loaded.reload} />
            <Report report={loaded.value.report} />
          </>
        )}
    </>
  );
}

/** One month or one year. */
function Period({ value, today, onNavigate }: {
  readonly value: string;
  readonly today: string;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const items = [{ id: "month", label: t("report.month") }, { id: "year", label: t("report.year") }] as const;
  return (
    <div className="filter-fields">
      <MonthPicker value={value} latest={isYear(value) ? year : month} href={periodHref} testId={PERIOD} onNavigate={onNavigate} />
      <ToggleGroup
        label={t("cash.span")}
        items={items}
        value={isYear(value) ? "year" : "month"}
        testId={SPAN}
        onChange={(next) => { onNavigate(periodHref(next === "year" ? value.slice(0, 4) : inYear(month, value.slice(0, 4), month))); }}
      />
    </div>
  );
}

function periodHref(period: string): string {
  return cashHref({ ...periodDays(period), group: "month" });
}

function Report({ report }: { readonly report: CashReport }) {
  const { t } = useTranslation();
  /* The engine sends every month of the period. One without cash has nothing to explain. */
  const months = report.months.filter((row) => row.withdrawalsMinor !== 0 || row.recordedMinor !== 0);
  if (months.length === 0 && report.lines.length === 0) {
    return <EmptyState testId={EMPTY} text={t("cash.none")} />;
  }
  return (
    <>
      <Months rows={months.toReversed()} />
      <CashLines rows={report.lines.toReversed()} />
    </>
  );
}

/** The newest month first. Withdrawn less registered is what nobody explained. */
function Months({ rows }: { readonly rows: readonly MonthRow[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const total = (pick: (row: MonthRow) => number) => rows.length > 1 ? <MoneyCell minor={rows.reduce((sum, row) => sum + pick(row), 0)} plain /> : undefined;
  const columns: readonly Column<MonthRow>[] = [
    { id: "month", header: t("cash.month"), main: true, cell: (row) => formatMonth(row.period, locale), foot: rows.length > 1 ? t("report.total") : undefined },
    { id: "out", header: t("cash.withdrawals"), align: "end", cell: (row) => <MoneyCell minor={row.withdrawalsMinor} plain />, foot: total((row) => row.withdrawalsMinor) },
    { id: "in", header: t("cash.recorded"), align: "end", cell: (row) => <MoneyCell minor={row.recordedMinor} plain />, foot: total((row) => row.recordedMinor) },
    { id: "left", header: t("cash.unexplained"), cell: (row) => <Left minor={row.unexplainedMinor} /> },
  ];
  return (
    <Card title={t("cash.by_month")} testId={MONTHS}>
      {wide ? <DataTable caption={t("cash.by_month")} columns={columns} rows={rows} rowId={(row) => row.period} /> : (
        <RowList
          label={t("cash.by_month")}
          rows={rows}
          rowId={(row) => row.period}
          face={(row) => ({
            title: formatMonth(row.period, locale),
            end: <Left minor={row.unexplainedMinor} />,
            detail: [
              `${t("cash.withdrawals")} ${formatMinor(row.withdrawalsMinor, locale)}`,
              `${t("cash.recorded")} ${formatMinor(row.recordedMinor, locale)}`,
            ].join(" · "),
          })}
        />
      )}
    </Card>
  );
}

function Left({ minor }: { readonly minor: number }) {
  const { t } = useTranslation();
  const amount = formatMinor(Math.abs(minor), useLocale());
  if (minor === 0) {
    return <Badge tone="ok">{t("cash.even")}</Badge>;
  }
  return minor > 0 ? <Badge tone="warn">{t("cash.missing", { amount })}</Badge> : <Badge tone="info">{t("cash.over", { amount })}</Badge>;
}

/** The engine sends no id for these lines, so a line has no link. */
function CashLines({ rows }: { readonly rows: readonly LineRow[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (rows.length === 0) {
    return null;
  }
  const numbered = rows.map((row, index) => ({ ...row, id: String(index) }));
  return (
    <Card title={t("cash.lines")} testId={LINES}>
      <RowList
        label={t("cash.lines")}
        rows={numbered}
        rowId={(row) => row.id}
        groupBy={(row) => formatDay(row.valueDate, locale, "long")}
        face={(row) => ({ title: row.merchantKey, end: <MoneyCell minor={row.amountMinor} /> })}
      />
    </Card>
  );
}
