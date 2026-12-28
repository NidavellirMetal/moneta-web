import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { ExtraActions } from "../api/extra.ts";
import { cashbackHref, cashbackQuery, programShown, type CashbackPage, type CashbackProgram, type CashbackReport } from "../domain/extra.ts";
import { formatMinor, formatMonth } from "../domain/format.ts";
import { monthName } from "../domain/period.ts";
import { Lines, type Line } from "./charts/Lines.tsx";
import { Badge } from "./kit/Badge.tsx";
import { Card } from "./kit/Card.tsx";
import { DataTable } from "./kit/DataTable.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import { Field } from "./kit/Field.tsx";
import type { Column } from "./kit/look.ts";
import { MoneyCell } from "./kit/MoneyCell.tsx";
import { MonthPicker } from "./kit/MonthPicker.tsx";
import { RowList } from "./kit/RowList.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { useMedia, WIDE } from "./kit/useMedia.ts";
import { PendingNotice } from "./PendingNotice.tsx";
import { useLoad } from "./remote.ts";
import { Reloaded, Waiting } from "./Remote.tsx";

const CASHBACK = "cashback";
const YEAR = "cashback-year";
const PROGRAM = "cashback-program";
const EMPTY = "cashback-empty";
const NO_PROGRAM = "cashback-none";
const TOTAL = "cashback-cumulative";
const STATEMENTS = "cashback-statements";
const MONTHS = "cashback-months";

type StatementRow = CashbackReport["statements"][number];

/** What one programme paid in a year, beside what its rate promises. Nothing here changes a rate. */
export function CashbackScreen({ path, actions, onNavigate, now = new Date() }: {
  readonly path: string;
  readonly actions: ExtraActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const query = cashbackQuery(path, now);
  const read = useCallback(() => actions.loadCashback(query.year, query.program), [actions, query.year, query.program]);
  const loaded = useLoad(read, { keep: true });
  const page = loaded.value;
  const what = t("cashback.what");
  return (
    <>
      <div className="filter-fields">
        <MonthPicker
          value={String(query.year)}
          latest={String(now.getFullYear())}
          href={(year) => cashbackHref(year, query.program)}
          testId={YEAR}
          onNavigate={onNavigate}
        />
        <Programs programs={page?.programs ?? []} chosen={query.program} onChoose={(code) => { onNavigate(cashbackHref(String(query.year), code)); }} />
      </div>
      <PendingNotice prefix={CASHBACK} report={page?.report ?? null} onNavigate={onNavigate} />
      {page === null
        ? <Waiting prefix={CASHBACK} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={CASHBACK} what={what} load={loaded} />
            <Year page={page} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

/** One programme needs no choice. */
function Programs({ programs, chosen, onChoose }: {
  readonly programs: readonly CashbackProgram[];
  readonly chosen: string;
  readonly onChoose: (code: string) => void;
}) {
  const { t } = useTranslation();
  if (programs.length < 2) {
    return null;
  }
  return (
    <Field label={t("cashback.program")}>
      {(control) => (
        <select {...control} data-testid={PROGRAM} value={programShown(programs, chosen)?.code} onChange={(event) => { onChoose(event.currentTarget.value); }}>
          {programs.map(({ code, name, active }) => (
            <option key={code} value={code}>{active ? name : t("cashback.old", { name })}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Year({ page, onNavigate }: { readonly page: CashbackPage; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const { report } = page;
  if (report === null) {
    return <EmptyState testId={NO_PROGRAM} text={t("cashback.no_program")} />;
  }
  if (report.statements.length === 0) {
    return <EmptyState testId={EMPTY} text={t("cashback.no_statement", { year: report.year })} />;
  }
  return (
    <>
      <Totals report={report} />
      <Months report={report} onNavigate={onNavigate} />
      <Statements report={report} />
    </>
  );
}

function Totals({ report }: { readonly report: CashbackReport }) {
  const { t } = useTranslation();
  const estimated = report.statements.reduce((sum, row) => sum + row.estimatedMinor, 0);
  return (
    <dl className="stats">
      <div className="stat"><dt>{t("cashback.cumulative")}</dt><dd><MoneyCell testId={TOTAL} minor={report.cumulativeMinor} plain /></dd></div>
      <div className="stat"><dt>{t("cashback.estimated")}</dt><dd><MoneyCell minor={estimated} plain /></dd></div>
    </dl>
  );
}

function Months({ report, onNavigate }: { readonly report: CashbackReport; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { months } = report;
  if (months.length < 2) {
    return null;
  }
  const lines: readonly Line[] = [
    { code: "reported", label: t("cashback.reported"), slot: 1, values: months.map((month) => month.reportedMinor) },
    { code: "estimated", label: t("cashback.estimated"), slot: 2, values: months.map((month) => month.estimatedMinor) },
  ];
  return (
    <Lines
      text={{ id: MONTHS, testId: MONTHS, title: t("cashback.by_month"), empty: t("report.none") }}
      moments={months.map(({ period }) => ({ period, short: monthName(period, locale, "short"), label: formatMonth(period, locale) }))}
      lines={lines}
      plain
      onNavigate={onNavigate}
    />
  );
}

/** The newest first, as on the page of the card. */
function Statements({ report }: { readonly report: CashbackReport }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const rows = report.statements.toSorted((a, b) => b.period.localeCompare(a.period));
  const columns: readonly Column<StatementRow>[] = [
    { id: "period", header: t("cashback.period"), main: true, cell: (row) => formatMonth(row.period, locale) },
    { id: "eligible", header: t("cashback.eligible"), align: "end", cell: (row) => <MoneyCell minor={row.eligibleMinor} plain /> },
    { id: "reported", header: t("cashback.reported"), align: "end", cell: (row) => <MoneyCell minor={row.reportedMinor} plain /> },
    { id: "estimated", header: t("cashback.estimated"), align: "end", cell: (row) => <MoneyCell minor={row.estimatedMinor} plain /> },
    { id: "state", header: t("cashback.state"), cell: (row) => <Gap row={row} /> },
  ];
  return (
    <Card title={t("cashback.statements")} testId={STATEMENTS}>
      {wide ? <DataTable caption={t("cashback.statements")} columns={columns} rows={rows} rowId={(row) => row.id} /> : (
        <RowList
          label={t("cashback.statements")}
          rows={rows}
          rowId={(row) => row.id}
          face={(row) => ({
            title: formatMonth(row.period, locale),
            end: <MoneyCell minor={row.reportedMinor} plain />,
            detail: <><span>{`${t("cashback.estimated")} ${formatMinor(row.estimatedMinor, locale)}`}</span>{" "}<Gap row={row} /></>,
          })}
        />
      )}
    </Card>
  );
}

/** Whether the card paid what the rate promises, in words. */
function Gap({ row }: { readonly row: StatementRow }) {
  const { t } = useTranslation();
  const amount = formatMinor(Math.abs(row.differenceMinor), useLocale());
  if (row.differenceMinor === 0) {
    return <Badge tone="ok">{t("cashback.even")}</Badge>;
  }
  return row.differenceMinor < 0
    ? <Badge tone="warn">{t("cashback.less", { amount })}</Badge>
    : <Badge tone="info">{t("cashback.more", { amount })}</Badge>;
}
