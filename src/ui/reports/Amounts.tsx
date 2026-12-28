import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Card } from "../kit/Card.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { RowList } from "../kit/RowList.tsx";
import { useMedia, WIDE } from "../kit/useMedia.ts";

/** One name with what was spent on it. */
export interface Amount {
  readonly id: string;
  readonly name: string;
  readonly minor: number;
  /** A second figure, such as the days between the first and the last line. */
  readonly detail?: string | undefined;
  readonly href: string;
}

/** Names with their amounts, the largest first: a table on a wide page, and a list on a phone. */
export function Amounts({ title, note, name, detail, testId, rows, onNavigate }: {
  readonly title: string;
  readonly note?: ReactNode;
  /** What the names are. */
  readonly name: string;
  /** What the second figure is. */
  readonly detail?: string | undefined;
  readonly testId: string;
  readonly rows: readonly Amount[];
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const wide = useMedia(WIDE);
  const columns: readonly Column<Amount>[] = [
    { id: "name", header: name, main: true, cell: (row) => row.name },
    ...(detail === undefined ? [] : [{ id: "detail", header: detail, cell: (row: Amount) => row.detail }]),
    { id: "total", header: t("reports.total"), align: "end", cell: (row) => <MoneyCell minor={row.minor} plain /> },
  ];
  return (
    <Card title={title} testId={testId}>
      {note}
      {wide
        ? <DataTable caption={title} columns={columns} rows={rows} rowId={(row) => row.id} rowHref={(row) => row.href} onNavigate={onNavigate} />
        : (
          <RowList
            label={title}
            rows={rows}
            rowId={(row) => row.id}
            rowHref={(row) => row.href}
            face={(row) => ({ title: row.name, end: <MoneyCell minor={row.minor} plain />, detail: row.detail })}
            onNavigate={onNavigate}
          />
        )}
    </Card>
  );
}
