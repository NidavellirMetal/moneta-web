import { useCallback, useEffect, useRef, useState } from "react";

import type { LedgerActions } from "../api/ledger.ts";
import type { Subcategory } from "../domain/txnRead.ts";
import { isFailure, type Failure } from "../api/outcome.ts";

export interface Subcategories {
  /** The subcategories of every category that was read. */
  readonly rows: readonly Subcategory[];
  /** The categories that were read. */
  readonly known: ReadonlySet<string>;
  readonly failure: Failure | null;
  /** Ask again for the ones that failed. */
  readonly retry: () => void;
}

type Held = ReadonlyMap<string, readonly Subcategory[]>;

/** The subcategories of these categories. Each category is read once for each page. */
export function useSubcategories(actions: Pick<LedgerActions, "subcategories">, categoryIds: readonly string[]): Subcategories {
  const [held, setHeld] = useState<Held>(new Map());
  const [failure, setFailure] = useState<Failure | null>(null);
  const asked = useRef(new Set<string>());
  const wanted = [...new Set(categoryIds)].filter((id) => id !== "").sort().join(" ");
  const read = useCallback((ids: string) => {
    for (const id of ids.split(" ").filter((item) => item !== "" && !asked.current.has(item))) {
      asked.current.add(id);
      void actions.subcategories(id).then((result) => {
        if (isFailure(result)) {
          asked.current.delete(id);
          setFailure(result);
        } else {
          setHeld((before) => new Map(before).set(id, result.rows));
        }
      });
    }
  }, [actions]);
  useEffect(() => { read(wanted); }, [read, wanted]);
  return {
    rows: [...held.values()].flat(),
    known: new Set(held.keys()),
    failure,
    retry: () => {
      setFailure(null);
      read(wanted);
    },
  };
}
