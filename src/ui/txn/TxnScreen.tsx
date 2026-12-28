import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { refused } from "../../api/outcome.ts";
import type { RunActions } from "../../api/reclassify.ts";
import { isoDate } from "../../domain/extra.ts";
import { listHref, readFilter, type LineFilter } from "../../domain/filters.ts";
import { txnId } from "../../domain/txnPath.ts";
import type { TxnCatalog, TxnRow } from "../../domain/txnRead.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { useMedia } from "../kit/useMedia.ts";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Line } from "./Drawer.tsx";
import { LineFilters } from "./Filters.tsx";
import { LineList } from "./List.tsx";
import { Reapply } from "./Reapply.tsx";
import { useLines } from "./useLines.ts";
import { Views } from "./Views.tsx";

const TXN = "txn";
const EXPORT = "txn-export";
/** Wide enough for a line beside the list. Under it, the line takes the page. */
const BESIDE = "(min-width: 1200px)";

const NO_RUNS = () => Promise.resolve(refused(404, "not_found"));

const IDLE_RUNS: RunActions = { preview: NO_RUNS, list: NO_RUNS, state: NO_RUNS, load: NO_RUNS, apply: NO_RUNS, revert: NO_RUNS };

interface TxnProps {
  readonly path: string;
  readonly actions: LedgerActions;
  readonly runs?: RunActions;
  /** The id of the signed-in person. */
  readonly me: string;
  readonly now?: Date;
  readonly onNavigate: (path: string) => void;
}

/** Registered lines, and the line that is open. */
export function TxnScreen(props: TxnProps) {
  const { t } = useTranslation();
  const names = useLoad(props.actions.catalog);
  if (names.value === null) {
    return <Waiting prefix={TXN} what={t("txn.what")} failure={names.failure} onRetry={names.reload} />;
  }
  return (
    <>
      <Reloaded prefix={TXN} load={names} />
      <Ledger {...props} catalog={names.value} />
    </>
  );
}

function Ledger({ path, actions, runs = IDLE_RUNS, me, now = new Date(), catalog, onNavigate }: TxnProps & { readonly catalog: TxnCatalog }) {
  const filter = useFilter(path);
  const lines = useLines(actions, filter, me);
  const id = txnId(path);
  const [edits, setEdits] = useState(0);
  const beside = useMedia(BESIDE);
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLineFocus(id, list, heading);
  const edited = (rows: readonly TxnRow[]) => {
    lines.put(rows);
    setEdits((count) => count + 1);
  };
  const listed = id === null || beside;
  return (
    <>
      {listed ? (
        <>
          <Tools catalog={catalog} actions={actions} runs={runs} filter={filter} onNavigate={onNavigate} />
          <LineFilters filter={filter} catalog={catalog} actions={actions} today={isoDate(now)} onChange={(next) => { onNavigate(listHref(next)); }} />
        </>
      ) : null}
      <div className={id === null ? "ledger" : "ledger ledger-open"}>
        {listed ? (
          <div ref={list} className="ledger-list">
            <LineList lines={lines} actions={actions} catalog={catalog} filter={filter} open={id} onEdited={edited} onNavigate={onNavigate} />
          </div>
        ) : null}
        {id === null ? null : (
          <Line
            key={id}
            id={id}
            edits={edits}
            heading={heading}
            catalog={catalog}
            actions={actions}
            runs={runs}
            me={me}
            filter={filter}
            onNavigate={onNavigate}
            onSaved={(line) => { lines.put([line]); }}
          />
        )}
      </div>
    </>
  );
}

/** The same filters while the query stays the same, whatever line is open. */
function useFilter(path: string): LineFilter {
  const query = path.split("?")[1] ?? "";
  return useMemo(() => readFilter(`?${query}`), [query]);
}

function Tools({ catalog, actions, runs, filter, onNavigate }: {
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly runs: RunActions;
  readonly filter: LineFilter;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="txn-tools">
      <Views actions={actions.views} filter={filter} onNavigate={onNavigate} />
      <Reapply catalog={catalog} runs={runs} onNavigate={onNavigate} />
      <ButtonLink testId={EXPORT} href={exportPage(filter.from, filter.to)} onNavigate={onNavigate}>{t("txn.export")}</ButtonLink>
    </div>
  );
}

/** Opening a line moves the focus to it, and closing it moves the focus back to its row. */
function useLineFocus(id: string | null, list: RefObject<HTMLElement | null>, heading: RefObject<HTMLElement | null>): void {
  const shown = useRef(id);
  useEffect(() => {
    const before = shown.current;
    shown.current = id;
    if (id !== null && id !== before) {
      heading.current?.focus();
    }
    if (id === null && before !== null && document.activeElement === document.body) {
      focusRow(list.current, before);
    }
  }, [id, list, heading]);
}

function focusRow(list: HTMLElement | null, id: string): void {
  const rows = list === null ? [] : [...list.querySelectorAll<HTMLElement>("[data-row]")];
  const row = rows.find((item) => item.dataset.row === id);
  (row?.querySelector<HTMLElement>("a") ?? row)?.focus();
}

/** The export takes whole days and no other filter, so only the period goes along. */
function exportPage(from: string, to: string): string {
  return from === "" || to === "" ? "/settings/inputs" : `/settings/inputs?${new URLSearchParams({ from, to }).toString()}`;
}
