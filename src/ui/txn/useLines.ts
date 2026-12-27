import { useCallback, useState } from "react";

import type { LedgerActions } from "../../api/ledger.ts";
import type { LineTotals } from "../../api/nextContract.ts";
import { isFailure } from "../../api/outcome.ts";
import { lineQuery, type LineFilter } from "../../domain/filters.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { usePages, type Page, type Pages } from "../usePages.ts";

const PAGE_SIZE = 50;

export interface Lines extends Pages<TxnRow> {
  /** What the filters match on every page. */
  readonly totals: LineTotals | null;
  /** Show these rows as they are after an edit. The place in the list stays. */
  readonly put: (rows: readonly TxnRow[]) => void;
}

interface Edited {
  readonly first: Page<TxnRow> | null;
  readonly rows: ReadonlyMap<string, TxnRow>;
  readonly totals: LineTotals | null;
}

const NOTHING: ReadonlyMap<string, TxnRow> = new Map();

/** The lines of these filters, page after page, with the edits of this visit. */
export function useLines(actions: LedgerActions, filter: LineFilter, me: string): Lines {
  const read = useCallback((cursor: string | null) => actions.lines(lineQuery(filter, me, cursor, PAGE_SIZE)), [actions, filter, me]);
  const pages = usePages(read);
  const { first } = pages;
  const [held, setHeld] = useState<Edited>({ first: null, rows: NOTHING, totals: null });
  const edited = held.first === first ? held : { first, rows: NOTHING, totals: null };
  const put = (rows: readonly TxnRow[]) => {
    setHeld((before) => {
      const known = before.first === first ? before : edited;
      return { ...known, rows: new Map([...known.rows, ...rows.map((row) => [row.id, row] as const)]) };
    });
    // An edited line can stop matching the filters. It stays on screen, and the totals say so.
    void actions.lines(lineQuery(filter, me, null, 1)).then((page) => {
      setHeld((before) => before.first === first && !isFailure(page) ? { ...before, totals: page.totals ?? null } : before);
    });
  };
  return {
    ...pages,
    rows: pages.rows?.map((row) => edited.rows.get(row.id) ?? row) ?? null,
    totals: edited.totals ?? first?.totals ?? null,
    put,
  };
}
