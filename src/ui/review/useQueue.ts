import { useCallback, useEffect, useReducer, useState } from "react";

import type { ReviewActions, ReviewCatalog } from "../../api/review.ts";
import { firstFailure, type Failure } from "../../api/outcome.ts";
import { listed, NEW_VISIT, reduceVisit, type Listed, type Tab, type VisitEvent } from "../../domain/reviewQueue.ts";
import type { ReviewCard } from "../../domain/review.ts";
import { useLoad } from "../remote.ts";
import { usePages, type Pages } from "../usePages.ts";

/** Under this many lines, the next page is read before the person runs out. */
const FEW = 20;

/** One list: its rows with this visit applied, and its paging. */
export interface QueueList extends Listed {
  readonly pages: Pages<ReviewCard>;
}

export interface Queue {
  /** Null until the labels and the first page of each pending list are there. */
  readonly catalog: ReviewCatalog | null;
  readonly failure: Failure | null;
  /** Try the reads that failed again. */
  readonly retry: () => void;
  readonly lists: Readonly<Record<Tab, QueueList>>;
  readonly apply: (event: VisitEvent) => void;
  /** Read the pending lists again and forget what was not saved. */
  readonly reload: () => void;
  /** Read the pending lists again and keep what was not saved. */
  readonly refresh: () => void;
  /** The person changed a line and has not saved it. */
  readonly drafted: boolean;
  /** Rows were put aside or restored, so the lists they moved to are read again. */
  readonly moved: (ids: readonly string[], to: "aside" | "pending") => void;
}

export function useQueue(actions: ReviewActions, batch: string): Queue {
  const catalog = useLoad(useCallback(() => actions.catalog(), [actions]));
  const high = usePages(useCallback((cursor: string | null) => actions.page(batch, "high", cursor), [actions, batch]));
  const decide = usePages(useCallback((cursor: string | null) => actions.page(batch, "decide", cursor), [actions, batch]));
  const aside = usePages(useCallback((cursor: string | null) => actions.page(batch, "aside", cursor), [actions, batch]));
  const [visit, apply] = useReducer(reduceVisit, NEW_VISIT);
  const [restored, setRestored] = useState(NEW_VISIT);
  const reads = [catalog, high, decide, aside];
  const failed = firstFailure(...reads.flatMap((read) => read.failure ?? []));
  const rereadPending = () => {
    high.reload();
    decide.reload();
  };
  return {
    catalog: high.rows === null || decide.rows === null ? null : catalog.value,
    failure: failed,
    retry: () => { reads.filter((read) => read.failure !== null).forEach((read) => { read.reload(); }); },
    lists: {
      high: { ...listed(high.rows ?? [], visit), pages: high },
      decide: { ...listed(decide.rows ?? [], visit), pages: decide },
      aside: { ...listed(aside.rows ?? [], restored), pages: aside },
    },
    apply,
    reload: () => {
      apply({ type: "reset" });
      rereadPending();
    },
    refresh: () => {
      apply({ type: "fresh" });
      rereadPending();
    },
    drafted: visit.drafts.size > 0,
    moved: (ids, to) => {
      const back = to === "pending";
      setRestored((current) => reduceVisit(current, { type: back ? "leave" : "return", ids }));
      apply({ type: back ? "return" : "leave", ids });
      if (back) {
        rereadPending();
      }
      aside.reload();
    },
  };
}

/** Read the next page while `shown` lines are left, also when this visit used up all that were loaded. */
export function useReadAhead(list: QueueList, shown: number): void {
  const { end, moreBusy, moreFailure, more } = list.pages;
  const short = shown < FEW && !end && !moreBusy && moreFailure === null;
  useEffect(() => {
    if (short) {
      more();
    }
  }, [short, more]);
}
