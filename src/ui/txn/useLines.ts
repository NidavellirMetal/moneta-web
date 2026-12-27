import { useCallback, useState } from "react";

import type { LedgerActions } from "../../api/ledger.ts";
import { isFailure } from "../../api/outcome.ts";
import { EVERY_LINE, lineQuery, type LineFilter } from "../../domain/filters.ts";
import type { TxnRow } from "../../domain/txnRead.ts";
import { usePages, type Pages, type Totals } from "../usePages.ts";

const PAGE_SIZE = 50;
/** The longest page of the engine. */
const MOST = 200;

export interface Lines extends Pages<TxnRow> {
  /** Show these rows as they are after an edit. The place in the list stays. */
  readonly put: (rows: readonly TxnRow[]) => void;
}

interface Edited {
  readonly revision: number;
  readonly rows: ReadonlyMap<string, TxnRow>;
  readonly totals: Totals | null;
}

const NOTHING: ReadonlyMap<string, TxnRow> = new Map();

/**
 * The linked lines among these as they are now. The labels of an exchange fee
 * follow its purchase, and the engine does not say which fees did.
 */
async function followers(actions: LedgerActions, rows: readonly TxnRow[], me: string): Promise<readonly TxnRow[]> {
  const days = rows.filter((row) => row.linked).map((row) => row.valueDate).sort();
  const [from] = days;
  const to = days.at(-1);
  if (from === undefined || to === undefined) {
    return [];
  }
  const page = await actions.lines(lineQuery({ ...EVERY_LINE, linked: "yes", from, to }, me, null, MOST));
  return isFailure(page) ? [] : page.rows;
}

/** The lines of these filters, page after page, with the edits of this visit. */
export function useLines(actions: LedgerActions, filter: LineFilter, me: string): Lines {
  const read = useCallback((cursor: string | null) => actions.lines(lineQuery(filter, me, cursor, PAGE_SIZE)), [actions, filter, me]);
  const pages = usePages(read);
  const { revision } = pages;
  const [held, setHeld] = useState<Edited>({ revision: 0, rows: NOTHING, totals: null });
  const edited = held.revision === revision ? held : { revision, rows: NOTHING, totals: null };
  const keep = (rows: readonly TxnRow[]) => {
    setHeld((before) => {
      const known = before.revision === revision ? before : edited;
      return { ...known, rows: new Map([...known.rows, ...rows.map((row) => [row.id, row] as const)]) };
    });
  };
  const put = (rows: readonly TxnRow[]) => {
    keep(rows);
    if (rows.some((row) => row.linked)) {
      void followers(actions, pages.rows ?? [], me).then(keep);
    }
    // An edited line can stop matching the filters. It stays on screen, and the totals say so.
    void actions.lines(lineQuery(filter, me, null, 1)).then((page) => {
      setHeld((before) => before.revision === revision && !isFailure(page) ? { ...before, totals: page.totals ?? null } : before);
    });
  };
  return {
    ...pages,
    rows: pages.rows?.map((row) => edited.rows.get(row.id) ?? row) ?? null,
    totals: edited.totals ?? pages.totals,
    put,
  };
}
