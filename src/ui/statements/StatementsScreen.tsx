import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { StatementActions, StatementsPage } from "../../api/statements.ts";
import { formatDay, formatMinor } from "../../domain/format.ts";
import { statementHref, statementId, statementQuery, statementsHref, type CardStatement, type StatementQuery } from "../../domain/statements.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Field } from "../kit/Field.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { MonthPicker } from "../kit/MonthPicker.tsx";
import { RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { readFor, useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Statement } from "./Statement.tsx";
import { StatusBadge } from "./StatusBadge.tsx";

const STATEMENTS = "statements";
const YEAR = "statements-year";
const CARD = "statements-card";
const EMPTY = "statements-empty";
const LIST = "statements-list";
const IMPORT = "/import";

interface Shared {
  readonly query: StatementQuery;
  readonly actions: StatementActions;
  readonly onNavigate: (path: string) => void;
}

/** The statements of the credit cards, and whether the bank debit and the lines cover them. */
export function StatementsScreen({ path, actions, onNavigate, now = new Date() }: Omit<Shared, "query"> & { readonly path: string; readonly now?: Date }) {
  const query = statementQuery(path, now);
  const id = statementId(path);
  return id === ""
    ? <List query={query} latest={String(now.getFullYear())} actions={actions} onNavigate={onNavigate} />
    : <Statement key={id} id={id} back={statementsHref(query)} actions={actions} onNavigate={onNavigate} />;
}

function List({ query, latest, actions, onNavigate }: Shared & { readonly latest: string }) {
  const { t } = useTranslation();
  const { year, card } = query;
  const loaded = useLoad(useCallback(() => readFor({ year, card }, actions.list({ year, card })), [actions, year, card]), { keep: true });
  const shown = loaded.value;
  const what = t("statements.what");
  return (
    <>
      <div className="filter-fields">
        <MonthPicker value={year} latest={latest} href={(next) => statementsHref({ year: next, card })} testId={YEAR} onNavigate={onNavigate} />
        <Cards cards={shown?.page.cards ?? []} chosen={card} onChoose={(next) => { onNavigate(statementsHref({ year, card: next })); }} />
      </div>
      {shown === null
        ? <Waiting prefix={STATEMENTS} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={STATEMENTS} what={what} load={loaded} />
            <Rows page={shown.page} query={shown.query} onNavigate={onNavigate} />
          </>
        )}
    </>
  );
}

/** One card needs no choice, but an address that names it can be left. */
function Cards({ cards, chosen, onChoose }: {
  readonly cards: StatementsPage["cards"];
  readonly chosen: string;
  readonly onChoose: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (cards.length < 2 && chosen === "") {
    return null;
  }
  return (
    <Field label={t("statements.card")}>
      {(control) => (
        <select {...control} data-testid={CARD} value={chosen} onChange={(event) => { onChoose(event.target.value); }}>
          <option value="">{t("statements.every_card")}</option>
          {cards.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
    </Field>
  );
}

function Rows({ page, query, onNavigate }: { readonly page: StatementsPage; readonly query: StatementQuery; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const { rows, cards } = page;
  if (rows.length === 0) {
    return <EmptyState testId={EMPTY} text={t("statements.none", { year: query.year })} action={<ButtonLink href={IMPORT} onNavigate={onNavigate}>{t("statements.import")}</ButtonLink>} />;
  }
  const many = cards.length > 1;
  const href = (row: CardStatement) => statementHref(row.id, query);
  const columns: readonly Column<CardStatement>[] = [
    { id: "period", header: t("statements.period"), main: true, cell: (row) => t("statements.days", { from: formatDay(row.from, locale), to: formatDay(row.to, locale) }) },
    ...(many ? [{ id: "card", header: t("statements.card"), cell: (row: CardStatement) => row.accountName }] : []),
    { id: "debited", header: t("statements.debited"), align: "end", cell: (row) => <MoneyCell minor={row.debitedMinor} plain /> },
    { id: "lines", header: t("statements.lines"), align: "end", cell: (row) => row.lineCount },
    { id: "cashback", header: t("statements.cashback"), align: "end", cell: (row) => <MoneyCell minor={row.cashbackMinor} plain /> },
    { id: "status", header: t("statements.status"), cell: (row) => <StatusBadge statement={row} /> },
  ];
  return (
    <Card title={t("statements.of_year", { year: query.year })} testId={LIST}>
      {wide
        ? <DataTable caption={t("statements.of_year", { year: query.year })} columns={columns} rows={rows} rowId={(row) => row.id} rowHref={href} onNavigate={onNavigate} />
        : (
          <RowList
            label={t("statements.of_year", { year: query.year })}
            rows={rows}
            rowId={(row) => row.id}
            rowHref={href}
            face={(row) => ({
              title: t("statements.until", { day: formatDay(row.to, locale) }),
              end: formatMinor(row.debitedMinor, locale),
              detail: <>{many ? <span>{row.accountName}</span> : null}{" "}<StatusBadge statement={row} /></>,
            })}
            onNavigate={onNavigate}
          />
        )}
    </Card>
  );
}
