import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { formatRate } from "../../domain/format.ts";
import { spanOf } from "../../domain/household.ts";
import { EVERY_LINE, listHref } from "../../domain/filters.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { usePeriodName } from "./periodName.ts";

/** One figure of every period. */
export interface Figure<Row> {
  readonly id: string;
  readonly label: string;
  /** Minor units, or basis points of a rate. Null when the engine has no figure. */
  readonly value: (row: Row) => number | null;
  /** An amount whose sign says which way the money goes. A rate has no total. */
  readonly look?: "signed" | "rate" | undefined;
  /** In sight on a phone before the period is open. */
  readonly lead?: boolean | undefined;
}

interface PeriodRow {
  readonly period: string;
}

/**
 * The figures of a report, the newest period first. A wide page has a table
 * that scrolls in its own box, and a phone has one block to open for a period.
 */
export function PeriodTable<Row extends PeriodRow>({ title, note, testId, rows, figures, scopeId, onNavigate }: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly testId: string;
  readonly rows: readonly Row[];
  readonly figures: readonly Figure<Row>[];
  /** The scope whose lines the figures add up. */
  readonly scopeId: string;
  readonly onNavigate: (path: string) => void;
}) {
  const wide = useMedia(WIDE);
  const shown = rows.toReversed();
  const href = (row: Row) => listHref({ ...EVERY_LINE, ...spanOf(row.period), scope: scopeId });
  const Body = wide ? Wide : Narrow;
  return (
    <Card title={title} testId={testId}>
      {note}
      <Body title={title} rows={shown} figures={figures} href={href} onNavigate={onNavigate} />
    </Card>
  );
}

interface BodyProps<Row> {
  readonly title: string;
  readonly rows: readonly Row[];
  readonly figures: readonly Figure<Row>[];
  readonly href: (row: Row) => string;
  readonly onNavigate: (path: string) => void;
}

function Wide<Row extends PeriodRow>({ title, rows, figures, href, onNavigate }: BodyProps<Row>) {
  const { t } = useTranslation();
  const nameOf = usePeriodName();
  const many = rows.length > 1;
  const columns: readonly Column<Row>[] = [
    { id: "period", header: t("report.period"), main: true, cell: (row) => nameOf(row.period), foot: many ? t("report.total") : undefined },
    ...figures.map((figure): Column<Row> => ({
      id: figure.id,
      header: figure.label,
      align: "end",
      cell: (row) => <Value figure={figure} value={figure.value(row)} />,
      foot: many && figure.look !== "rate" ? <Value figure={figure} value={totalOf(rows, figure)} /> : undefined,
    })),
  ];
  return <DataTable caption={t("report.table", { title })} scroll columns={columns} rows={rows} rowId={(row) => row.period} rowHref={href} onNavigate={onNavigate} />;
}

/** Null when no period has the figure. */
function totalOf<Row>(rows: readonly Row[], figure: Figure<Row>): number | null {
  const known = rows.map(figure.value).filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
}

function Value<Row>({ figure, value }: { readonly figure: Figure<Row>; readonly value: number | null }) {
  const locale = useLocale();
  return figure.look === "rate" && value !== null
    ? <span className="money">{formatRate(value, locale)}</span>
    : <MoneyCell minor={value} plain={figure.look !== "signed"} />;
}

function Narrow<Row extends PeriodRow>({ rows, figures, href, onNavigate }: BodyProps<Row>) {
  const { t } = useTranslation();
  const nameOf = usePeriodName();
  const lead = figures.filter((figure) => figure.lead === true);
  return rows.map((row) => (
    <details key={row.period} className="period-more">
      <summary>
        <span className="period-name">{nameOf(row.period)}</span>
        {lead.map((figure) => <span key={figure.id} className="period-lead">{figure.label}{" "}<Value figure={figure} value={figure.value(row)} /></span>)}
      </summary>
      <dl className="period-figures">
        {figures.map((figure) => <div key={figure.id} className="period-figure"><dt>{figure.label}</dt><dd><Value figure={figure} value={figure.value(row)} /></dd></div>)}
      </dl>
      <ButtonLink href={href(row)} onNavigate={onNavigate}>{t("report.lines")}</ButtonLink>
    </details>
  ));
}
