import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { EVERY_LINE, lineQuery, type LineFilter } from "../../domain/filters.ts";
import { formatDay, formatMinor, type Locale } from "../../domain/format.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { SearchField } from "../kit/FilterBar.tsx";
import { useLoad } from "../remote.ts";
import { Waiting } from "../Remote.tsx";
import { useLocale } from "../kit/useLocale.ts";

/** Lines this many days before and after are offered before a search. */
const NEAR = 7;
const OFFERED = 20;

export function lineWords(row: TxnRow, locale: Locale): string {
  return `${formatDay(row.valueDate, locale)} · ${row.description} · ${formatMinor(row.amountMinor, locale, { signed: true })}`;
}

/** Find one registered line: among the ones near a day, or the ones that a text finds. */
export function LinePicker({ name, day, among = EVERY_LINE, arrange, lines, chosen, onChoose }: {
  /** The name of the radio buttons, and the start of the test ids. */
  readonly name: string;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  /** Filters that every offered line passes. */
  readonly among?: LineFilter | undefined;
  /** Leave lines out, or put the likely ones first. */
  readonly arrange: (rows: readonly TxnRow[]) => readonly TxnRow[];
  readonly lines: LedgerActions["lines"];
  readonly chosen: string;
  readonly onChoose: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  return (
    <>
      <SearchField label={t("txn.link_search")} value={text} onSearch={(next) => { setText(next.trim()); onChoose(""); }} />
      <Offered name={name} day={day} among={among} arrange={arrange} lines={lines} text={text} chosen={chosen} onChoose={onChoose} />
    </>
  );
}

function Offered({ name, day, among, arrange, lines, text, chosen, onChoose }: {
  readonly name: string;
  readonly day: string;
  readonly among: LineFilter;
  readonly arrange: (rows: readonly TxnRow[]) => readonly TxnRow[];
  readonly lines: LedgerActions["lines"];
  readonly text: string;
  readonly chosen: string;
  readonly onChoose: (id: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const found = useLoad(useCallback(() => {
    const near = { from: shiftDay(day, -NEAR), to: shiftDay(day, NEAR) };
    return lines(lineQuery({ ...among, ...(text === "" ? near : { q: text }) }, "", null, OFFERED));
  }, [lines, among, day, text]));
  if (found.value === null) {
    return <Waiting prefix={name} what={t("txn.what")} failure={found.failure} onRetry={found.reload} />;
  }
  const rows = arrange(found.value.rows);
  return (
    <fieldset className="options">
      <legend>{text === "" ? t("txn.link_near", { count: NEAR }) : t("txn.link_found")}</legend>
      {rows.length === 0 ? <p>{t("txn.link_none")}</p> : rows.map((row) => (
        <label key={row.id}>
          <input type="radio" name={name} value={row.id} checked={chosen === row.id} onChange={() => { onChoose(row.id); }} />
          <span>{lineWords(row, locale)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function shiftDay(day: string, by: number): string {
  const moved = new Date(`${day}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + by);
  return moved.toISOString().slice(0, 10);
}
