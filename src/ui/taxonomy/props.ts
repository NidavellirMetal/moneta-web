import type { TaxonomyActions, TaxonomyTree } from "../../api/taxonomy.ts";

/** What each window of the categories page gets. */
export interface OverProps {
  readonly tree: TaxonomyTree;
  readonly actions: TaxonomyActions;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}
