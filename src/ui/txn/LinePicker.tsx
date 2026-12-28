import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { EVERY_LINE, lineQuery } from "../../domain/filters.ts";
import { formatDay, formatMinor, type Locale } from "../../domain/format.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { SearchField } from "../kit/FilterBar.tsx";
import { LoadMore } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Waiting } from "../Remote.tsx";
import { usePages, type Pages } from "../usePages.ts";

/** Lines this many days before and after are offered before a search. */
const NEAR = 7;
const OFFERED = 20;

export function lineWords(row: TxnRow, locale: Locale): string {
  return `${formatDay(row.valueDate, locale)} · ${row.description} · ${formatMinor(row.amountMinor, locale, { signed: true })}`;
}

interface PickerProps {
  /** The name of the radio buttons, and the start of the test ids. */
  readonly name: string;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  /** Leave lines out, or put the likely ones first. */
  readonly arrange: (rows: readonly TxnRow[]) => readonly TxnRow[];
  /** Another identity reads the lines again. */
  readonly lines: LedgerActions["lines"];
  readonly chosen: string;
  readonly onChoose: (id: string) => void;
}

/** Find one registered line: among the ones near a day, or the ones that a text finds. */
export function LinePicker(props: PickerProps) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  return (
    <>
      <SearchField label={t("txn.link_search")} value={text} onSearch={(next) => { setText(next); props.onChoose(""); }} />
      <Offered {...props} text={text} />
    </>
  );
}

function Offered({ name, day, arrange, lines, text, chosen, onChoose }: PickerProps & { readonly text: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const box = useRef<HTMLFieldSetElement>(null);
  const found = usePages(useCallback((cursor: string | null) => {
    const near = { from: shiftDay(day, -NEAR), to: shiftDay(day, NEAR) };
    return lines(lineQuery({ ...EVERY_LINE, ...(text === "" ? near : { q: text }) }, "", cursor, OFFERED));
  }, [lines, day, text]));
  useNewLine(box, found);
  if (found.rows === null) {
    return <Waiting prefix={name} what={t("txn.what")} failure={found.failure} onRetry={found.reload} />;
  }
  // Two pages can bring the same line.
  const rows = arrange([...new Map(found.rows.map((row) => [row.id, row])).values()]);
  return (
    <>
      <fieldset ref={box} className="options">
        <legend>{text === "" ? t("txn.link_near", { count: NEAR }) : t("txn.link_found")}</legend>
        {rows.length === 0 ? <p>{t("txn.link_none")}</p> : rows.map((row) => (
          <label key={row.id}>
            <input type="radio" name={name} value={row.id} checked={chosen === row.id} onChange={() => { onChoose(row.id); }} />
            <span>{lineWords(row, locale)}</span>
          </label>
        ))}
      </fieldset>
      <LoadMore count={rows.length} end={found.end} busy={found.moreBusy} failure={found.moreFailure} onMore={found.more} />
    </>
  );
}

/** The first line of a page that was added takes the focus, wherever it is put. The button that asked for it can be gone. */
function useNewLine(box: RefObject<HTMLElement | null>, { rows, added }: Pages<TxnRow>): void {
  const id = added === null ? undefined : rows?.[added]?.id;
  useEffect(() => {
    if (id !== undefined) {
      [...box.current?.querySelectorAll("input") ?? []].find((input) => input.value === id)?.focus();
    }
  }, [box, id]);
}

function shiftDay(day: string, by: number): string {
  const moved = new Date(`${day}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + by);
  return moved.toISOString().slice(0, 10);
}
