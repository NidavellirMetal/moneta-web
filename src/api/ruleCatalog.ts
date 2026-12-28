import type { Client } from "openapi-fetch";

import type { RuleGroup } from "../domain/rules.ts";
import type { TxnCatalog } from "../domain/txnRead.ts";
import { loadCatalog, loadSubcategories, type LedgerActions } from "./ledger.ts";
import { isFailure, type Failure } from "./outcome.ts";
import { loadGroups } from "./rules.ts";
import { templateActions } from "./templates.ts";
import type { paths } from "../generated/schema.ts";

/** Every name that a rule can use: labels, people, accounts, templates, and groups. */
export interface RuleCatalog extends TxnCatalog {
  readonly templates: readonly { readonly id: string; readonly name: string }[];
  readonly groups: readonly RuleGroup[];
}

/** The names, for a page that shows what a rule says. */
export interface NameActions extends Pick<LedgerActions, "subcategories"> {
  readonly catalog: () => Promise<RuleCatalog | Failure>;
}

export function nameActions(api: Client<paths>): NameActions {
  return {
    catalog: () => loadNames(api),
    subcategories: (categoryId) => loadSubcategories(api, categoryId),
  };
}

async function loadNames(api: Client<paths>): Promise<RuleCatalog | Failure> {
  const [catalog, templates, groups] = await Promise.all([loadCatalog(api), templateActions(api).list(), loadGroups(api)]);
  if (isFailure(catalog)) {
    return catalog;
  }
  if (isFailure(templates)) {
    return templates;
  }
  return isFailure(groups) ? groups : { ...catalog, templates: templates.rows, groups: groups.items };
}
