import type { Client } from "openapi-fetch";

import { nextApi, readViews, type SavedView } from "./nextContract.ts";
import { isFailure, outcome, parsed, refused, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

/** The name of the list in the stored views. */
const PAGE = "transactions";
/** The codes that this page gives itself, before the engine refuses the list. */
const REPEATED = "view_name_taken";
const FULL = "too_many_views";
/** The most views that the engine keeps for one person, on every page. */
const MOST_VIEWS = 50;

type Views = { readonly rows: readonly SavedView[] };

export interface ViewActions {
  /** The views of the transactions list. */
  readonly list: () => Promise<Views | Failure>;
  /** Give the filters of a query a name. The answer has every view of the list. */
  readonly save: (name: string, query: string) => Promise<Views | Failure>;
  readonly remove: (name: string) => Promise<Views | Failure>;
}

export function viewActions(api: Client<paths>): ViewActions {
  return {
    list: async () => ofPage(await loadViews(api)),
    save: (name, query) => changeViews(api, (all) => {
      if (all.some((view) => isNamed(view, name))) {
        return refused(409, REPEATED);
      }
      return all.length >= MOST_VIEWS ? refused(422, FULL) : [...all, { name, page: PAGE, query }];
    }),
    remove: (name) => changeViews(api, (all) => all.filter((view) => !isNamed(view, name))),
  };
}

function isNamed(view: SavedView, name: string): boolean {
  return view.page === PAGE && view.name === name;
}

function ofPage(all: Views | Failure): Views | Failure {
  return isFailure(all) ? all : { rows: all.rows.filter((view) => view.page === PAGE) };
}

async function loadViews(api: Client<paths>): Promise<Views | Failure> {
  return parsed(await outcome(nextApi(api).GET("/api/v1/settings/saved-views")), readViews);
}

/** The engine replaces the whole list, so it is read just before, and the views of other pages stay. */
async function changeViews(api: Client<paths>, change: (all: readonly SavedView[]) => readonly SavedView[] | Failure): Promise<Views | Failure> {
  const stored = await loadViews(api);
  if (isFailure(stored)) {
    return stored;
  }
  const items = change(stored.rows);
  if (isFailure(items)) {
    return items;
  }
  return ofPage(parsed(await outcome(nextApi(api).PUT("/api/v1/settings/saved-views", { body: { items } })), readViews));
}
