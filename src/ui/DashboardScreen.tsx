import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { DashboardActions, DashboardBundle } from "../api/dashboard.ts";
import type { Series } from "../domain/chartOptions.ts";
import { dashboardMonth, dashboardMonthFrom, dashboardState, rankedCategories, type Dashboard } from "../domain/dashboard.ts";
import { dashSeries } from "../domain/dashSeries.ts";
import { formatMinor, formatMonth } from "../domain/format.ts";
import { monthName } from "../domain/period.ts";
import type { TaxCategory } from "../domain/taxonomy.ts";
import { monthLinesHref } from "../domain/txnPath.ts";
import { BarList } from "./charts/BarList.tsx";
import { Columns } from "./charts/Columns.tsx";
import { CashCard, ImportsCard, MerchantsCard, Stats, TransferCard, TransferLine } from "./DashboardCards.tsx";
import { ButtonLink } from "./kit/Button.tsx";
import { EmptyState } from "./kit/EmptyState.tsx";
import { MonthPicker } from "./kit/MonthPicker.tsx";
import { Notice } from "./kit/Notice.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { useMedia, WIDE } from "./kit/useMedia.ts";
import { useLoad } from "./remote.ts";
import { Reloaded, Waiting } from "./Remote.tsx";

const DASH = "dash";
const MONTH = "dash-month";
const PENDING = "dash-pending";
const REVIEW = "dash-review";
const EMPTY = "dash-empty";
const CATEGORIES = { id: "dash-categories", testId: "dash-categories" } as const;
const MONTHS = { id: "dash-months", testId: "dash-months" } as const;
/** A phone shows the first bars, and a button shows the rest. */
const FIRST = 6;
const ALL = ["income", "expenses", "savings", "invested", "cashback"] as const;
/** A phone starts with what was spent. */
const LEAD = ["expenses", "income", "savings"] as const;
const REST = ["invested", "cashback"] as const;

/**
 * One month of the ledger. Nothing here registers an imported line. The month
 * and the notice stay while another month loads, so the focus stays too.
 */
export function DashboardScreen({
  path,
  actions,
  onNavigate,
  now = new Date(),
}: {
  readonly path: string;
  readonly actions: DashboardActions;
  readonly onNavigate: (path: string) => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const month = dashboardMonthFrom(path, now);
  const latest = dashboardMonth(now);
  const read = useCallback(() => actions.load(month), [actions, month]);
  const loaded = useLoad(read);
  const what = t("dash.what");
  return (
    <>
      <MonthPicker value={month} latest={latest} href={monthHref} testId={MONTH} onNavigate={onNavigate} />
      <Pending board={loaded.value?.dashboard ?? null} onNavigate={onNavigate} />
      {loaded.value === null
        ? <Waiting prefix={DASH} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={DASH} what={what} load={loaded} />
            <Board bundle={loaded.value} latest={latest} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

function monthHref(month: string): string {
  return `/dashboard?month=${month}`;
}

/** Lines that wait are in no total, so the page says how many there are. */
function Pending({ board, onNavigate }: { readonly board: Dashboard | null; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const count = board?.pendingCount ?? 0;
  const text = wide
    ? t("dash.pending_month", { count, amount: formatMinor(board?.pendingMinor ?? 0, locale) })
    : t("kit.count.pending", { count });
  return (
    <Notice
      tone="warn"
      testId={PENDING}
      action={<ButtonLink href="/review" variant="primary" testId={REVIEW} onNavigate={onNavigate}>{wide ? t("dash.review", { count }) : t("nav.review")}</ButtonLink>}
    >
      {count === 0 ? null : text}
    </Notice>
  );
}

/** Beside each other on a wide page. On a phone the order goes from what matters most. */
function Board({ bundle, latest, onNavigate }: { readonly bundle: DashboardBundle; readonly latest: string; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const { dashboard: board, categories } = bundle;
  const state = dashboardState(board, latest);
  if (state === "new") {
    return <EmptyState testId={EMPTY} text={t("dash.empty")} action={<ButtonLink href="/import" variant="primary" onNavigate={onNavigate}>{t("nav.import")}</ButtonLink>} />;
  }
  const series = dashSeries(board, categories, locale);
  return (
    <>
      <Stats board={board} shown={wide ? ALL : LEAD} />
      {wide ? null : <TransferLine board={board} onNavigate={onNavigate} />}
      <div className="board">
        <div className="board-main">
          <CategoryChart board={board} series={series} categories={categories} quiet={state === "quiet"} first={wide ? undefined : FIRST} onNavigate={onNavigate} />
          <MonthChart board={board} series={series} onNavigate={onNavigate} />
        </div>
        <div className="board-side">
          {wide ? <TransferCard board={board} onNavigate={onNavigate} /> : <Stats board={board} shown={REST} />}
          <CashCard board={board} onNavigate={onNavigate} />
          <ImportsCard board={board} onNavigate={onNavigate} />
          <MerchantsCard board={board} />
        </div>
      </div>
    </>
  );
}

function CategoryChart({ board, series, categories, quiet, first, onNavigate }: {
  readonly board: Dashboard;
  readonly series: readonly Series[];
  readonly categories: readonly TaxCategory[];
  /** The month has no line at all, and not only no spending. */
  readonly quiet: boolean;
  readonly first: number | undefined;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const month = formatMonth(board.month, useLocale());
  const looks = new Map(series.map((item) => [item.code, item]));
  const ids = new Map(categories.map((row) => [row.code, row.id]));
  return (
    <BarList
      text={{ ...CATEGORIES, title: t("dash.categories"), empty: quiet ? t("dash.no_result", { month }) : t("dash.no_expenses", { month }) }}
      averageLabel={t("dash.average")}
      first={first}
      bars={rankedCategories(board).map((row) => ({
        code: row.code,
        label: looks.get(row.code)?.label ?? row.code,
        slot: looks.get(row.code)?.slot ?? null,
        minor: row.amountMinor,
        averageMinor: row.averageMinor,
        href: monthLinesHref(board.month, ids.get(row.code)),
        testId: `dash-bar-${row.code}`,
      }))}
      onNavigate={onNavigate}
    />
  );
}

function MonthChart({ board, series, onNavigate }: {
  readonly board: Dashboard;
  readonly series: readonly Series[];
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <Columns
      text={{ ...MONTHS, title: t("dash.months"), empty: t("dash.no_result", { month: formatMonth(board.month, locale) }) }}
      stacks={board.months.map((row) => ({
        period: row.period,
        short: monthName(row.period, locale, "short"),
        label: formatMonth(row.period, locale),
        amounts: Object.fromEntries(row.categories.map((item) => [item.code, item.amountMinor])),
        lineMinor: row.incomeMinor,
        href: monthHref(row.period),
        testId: `dash-month-${row.period}`,
      }))}
      series={series}
      lineLabel={t("dash.income")}
      onNavigate={onNavigate}
    />
  );
}
