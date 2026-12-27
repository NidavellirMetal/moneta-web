import { useCallback, useState } from "react";

import type { Failure } from "../api/outcome.ts";
import { useAction, useLoad } from "./remote.ts";

/** How many rows a list has on all its pages, and their sum. */
export interface Totals {
  readonly count: number;
  readonly totalMinor: number;
}

/** One page of a list, and the cursor of the next one. */
export interface Page<Row> {
  readonly rows: readonly Row[];
  readonly next: string | null;
  /** What the list holds on every page, when the server counts it. */
  readonly totals?: Totals | null;
}

export interface Pages<Row> {
  /** Every row that is loaded, or null before the first page. */
  readonly rows: readonly Row[] | null;
  /** What the first page says about the whole list. */
  readonly totals: Totals | null;
  /** Another number after each read of the first page. */
  readonly revision: number;
  /** Why the first page failed. */
  readonly failure: Failure | null;
  readonly reload: () => void;
  /** Read the next page. */
  readonly more: () => void;
  readonly moreBusy: boolean;
  readonly moreFailure: Failure | null;
  /** There is no page after this one. */
  readonly end: boolean;
  /** The index of the first row of the last page that was added, for the focus. Null before that. */
  readonly added: number | null;
}

const LOST_CURSOR = "invalid_cursor";

interface Tail<Row> {
  readonly first: Page<Row> | null;
  readonly revision: number;
  readonly pages: readonly Page<Row>[];
  readonly used: readonly string[];
}

/**
 * A list that grows by one page at a time. A new `read` identity means new
 * filters, so wrap it in `useCallback`. The list ends when the server gives no
 * cursor, or one that was used before (APP-PAGE-001). A page that arrives for
 * earlier filters is dropped (APP-PAGE-003). A cursor that the server no longer
 * accepts starts the list again at its first page.
 */
export function usePages<Row>(read: (cursor: string | null) => Promise<Page<Row> | Failure>): Pages<Row> {
  const load = useLoad(useCallback(() => read(null), [read]));
  const { value: first, revision } = load;
  const [held, setHeld] = useState<Tail<Row>>({ first: null, revision: 0, pages: [], used: [] });
  const tail = held.revision === revision ? { ...held, first } : { first, revision, pages: [], used: [] };
  const action = useAction(String(revision));
  const next = nextOf(tail);
  const more = () => {
    if (next !== null) {
      action.run(() => read(next), (page) => {
        setHeld({ first, revision, pages: [...tail.pages, page], used: [...tail.used, next] });
      }, (failure) => {
        if (failure.code === LOST_CURSOR) {
          load.reload();
        }
      });
    }
  };
  return {
    ...rowsOf(tail),
    totals: first?.totals ?? null,
    revision,
    failure: load.failure,
    reload: load.reload,
    more,
    moreBusy: action.busy,
    moreFailure: action.failure?.code === LOST_CURSOR ? null : action.failure,
    end: next === null,
  };
}

/** The cursor of the next page, or null at the end. */
function nextOf<Row>({ first, pages, used }: Tail<Row>): string | null {
  const next = (pages.at(-1) ?? first)?.next ?? null;
  return next === null || used.includes(next) ? null : next;
}

function rowsOf<Row>({ first, pages }: Tail<Row>): Pick<Pages<Row>, "rows" | "added"> {
  if (first === null) {
    return { rows: null, added: null };
  }
  const rows = [first, ...pages].flatMap((page) => page.rows);
  const last = pages.at(-1);
  return { rows, added: last === undefined ? null : rows.length - last.rows.length };
}
