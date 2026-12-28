import type { Client } from "openapi-fetch";

import {
  readApplied,
  readCategories,
  readLegacy,
  readSubcategoryPage,
  readTags,
  type BudgetClass,
  type CategoryKind,
  type LabelBody,
  type LegacyMap,
  type TagKind,
  type TaxCategory,
  type TaxSubcategory,
  type TaxTag,
} from "../domain/taxonomy.ts";
import { readTotals } from "../domain/txnRead.ts";
import { failureOf, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import { everyPage } from "./pages.ts";
import type { paths } from "../generated/schema.ts";

interface CategorySave {
  readonly id: string;
  readonly label: LabelBody;
  readonly budget: BudgetClass;
  readonly sort: number;
}

interface CategoryCreate extends Omit<CategorySave, "id"> {
  readonly code: string;
  readonly kind: CategoryKind;
}

export interface TagBody {
  readonly name: string;
  readonly kind: TagKind;
}

interface LegacySave {
  readonly id: string;
  /** Empty for none. */
  readonly subcategoryId: string;
  readonly tagIds: readonly string[];
}

interface LegacyCreate {
  readonly legacyCategory: string;
  readonly legacyLabel: string;
}

/** The categories with everything under them. */
export interface TaxonomyTree {
  readonly categories: readonly TaxCategory[];
  readonly subcategories: readonly TaxSubcategory[];
}

export interface LegacyPage extends TaxonomyTree {
  readonly rows: readonly LegacyMap[];
  readonly tags: readonly TaxTag[];
}

/** Reads and edits of the categories page. None of these register a ledger line. */
export interface TaxonomyActions {
  readonly tree: () => Promise<TaxonomyTree | Failure>;
  readonly createCategory: (body: CategoryCreate) => Promise<Failure | null>;
  readonly saveCategory: (body: CategorySave) => Promise<Failure | null>;
  /** Archive a category or bring it back. `disableRules` also turns off the rules that name it. */
  readonly keepCategory: (id: string, active: boolean, disableRules: boolean) => Promise<Failure | null>;
  readonly createSubcategory: (categoryId: string, code: string, label: LabelBody) => Promise<Failure | null>;
  readonly saveSubcategory: (id: string, code: string, label: LabelBody) => Promise<Failure | null>;
  readonly keepSubcategory: (row: TaxSubcategory, active: boolean, disableRules: boolean) => Promise<Failure | null>;
  /** Move everything of one subcategory to another of the same category, and delete the first. */
  readonly merge: (id: string, intoId: string) => Promise<Failure | null>;
  /** How many registered lines have a part in the subcategory. */
  readonly countLines: (subcategoryId: string) => Promise<{ readonly count: number } | Failure>;
  readonly tags: () => Promise<{ readonly items: readonly TaxTag[] } | Failure>;
  readonly createTag: (body: TagBody) => Promise<Failure | null>;
  readonly saveTag: (id: string, body: TagBody) => Promise<Failure | null>;
  readonly legacy: () => Promise<LegacyPage | Failure>;
  readonly createLegacy: (body: LegacyCreate) => Promise<Failure | null>;
  readonly saveLegacy: (body: LegacySave) => Promise<Failure | null>;
  readonly applyLegacy: () => Promise<{ readonly applied: number } | Failure>;
}

const ALL = { params: { query: { limit: 200 } } };

export function taxonomyActions(api: Client<paths>): TaxonomyActions {
  return {
    ...categoryActions(api),
    ...subcategoryActions(api),
    tags: () => loadTags(api),
    createTag: async (body) => failureOf(await outcome(api.POST("/api/v1/tags", { body }))),
    saveTag: async (id, body) => failureOf(await outcome(api.PATCH("/api/v1/tags/{tag_id}", { params: { path: { tag_id: id } }, body }))),
    legacy: () => loadLegacy(api),
    createLegacy: async ({ legacyCategory, legacyLabel }) => failureOf(await outcome(api.POST("/api/v1/legacy-label-map", {
      body: { legacy_category: legacyCategory, legacy_label: legacyLabel, tag_ids: [] },
    }))),
    saveLegacy: async ({ id, subcategoryId, tagIds }) => failureOf(await outcome(api.PATCH("/api/v1/legacy-label-map/{mapping_id}", {
      params: { path: { mapping_id: id } },
      body: { subcategory_id: subcategoryId === "" ? null : subcategoryId, tag_ids: [...tagIds] },
    }))),
    applyLegacy: async () => parsed(await outcome(api.POST("/api/v1/legacy-label-map:apply")), (data) => {
      const applied = readApplied(data);
      return applied === null ? null : { applied };
    }),
  };
}

function categoryActions(api: Client<paths>): Pick<TaxonomyActions, "tree" | "createCategory" | "saveCategory" | "keepCategory"> {
  return {
    tree: () => loadTree(api),
    createCategory: async ({ code, label, kind, budget, sort }) => failureOf(await outcome(api.POST("/api/v1/categories", {
      body: { code, label, kind, budget_class: budget, sort },
    }))),
    saveCategory: async ({ id, label, budget, sort }) => failureOf(await outcome(api.PATCH("/api/v1/categories/{category_id}", {
      params: { path: { category_id: id } },
      body: { label, budget_class: budget, sort },
    }))),
    keepCategory: async (id, active, disableRules) => failureOf(await outcome(api.PATCH("/api/v1/categories/{category_id}", {
      params: { path: { category_id: id }, query: { disable_rules: disableRules } },
      body: { active },
    }))),
  };
}

type SubcategoryActions = Pick<TaxonomyActions, "createSubcategory" | "saveSubcategory" | "keepSubcategory" | "merge" | "countLines">;

/** The engine takes the code and the names with every change of a subcategory. */
function subcategoryActions(api: Client<paths>): SubcategoryActions {
  return {
    createSubcategory: async (categoryId, code, label) => failureOf(await outcome(api.POST("/api/v1/categories/{category_id}/subcategories", {
      params: { path: { category_id: categoryId } },
      body: { code, label },
    }))),
    saveSubcategory: async (id, code, label) => failureOf(await outcome(api.PATCH("/api/v1/subcategories/{subcategory_id}", {
      params: { path: { subcategory_id: id } },
      body: { code, label },
    }))),
    keepSubcategory: async ({ id, code, label }, active, disableRules) => failureOf(await outcome(api.PATCH("/api/v1/subcategories/{subcategory_id}", {
      params: { path: { subcategory_id: id }, query: { disable_rules: disableRules } },
      body: { code, label: label.en === "" ? { "pt-PT": label.pt } : { "pt-PT": label.pt, en: label.en }, active },
    }))),
    merge: async (id, intoId) => failureOf(await outcome(api.POST("/api/v1/subcategories/{subcategory_id}:merge", {
      params: { path: { subcategory_id: id } },
      body: { into_id: intoId },
    }))),
    countLines: async (subcategoryId) => parsed(await outcome(api.GET("/api/v1/transactions", {
      params: { query: { limit: 1, subcategory_ids: [subcategoryId] } },
    })), readTotals),
  };
}

/** The engine lists the subcategories of one category at a time. A household has a dozen categories. */
async function loadTree(api: Client<paths>): Promise<TaxonomyTree | Failure> {
  const categories = parsed(await outcome(api.GET("/api/v1/categories", ALL)), readCategories);
  if (isFailure(categories)) {
    return categories;
  }
  const lists = await Promise.all(categories.map(({ id }) => loadUnder(api, id)));
  const failed = lists.find((list) => isFailure(list));
  return failed ?? { categories, subcategories: lists.flatMap((list) => isFailure(list) ? [] : list) };
}

async function loadUnder(api: Client<paths>, id: string, cursor: string | null = null, before: readonly TaxSubcategory[] = []): Promise<readonly TaxSubcategory[] | Failure> {
  const page = parsed(await outcome(api.GET("/api/v1/categories/{category_id}/subcategories", {
    params: { path: { category_id: id }, query: { limit: 200, ...(cursor === null ? {} : { cursor }) } },
  })), readSubcategoryPage);
  if (isFailure(page)) {
    return page;
  }
  const rows = [...before, ...page.rows];
  return page.next === null || page.next === cursor ? rows : loadUnder(api, id, page.next, rows);
}

async function loadTags(api: Client<paths>): Promise<{ readonly items: readonly TaxTag[] } | Failure> {
  const items = parsed(await everyPage((query) => outcome(api.GET("/api/v1/tags", { params: { query } }))), readTags);
  return isFailure(items) ? items : { items };
}

async function loadLegacy(api: Client<paths>): Promise<LegacyPage | Failure> {
  const [sent, tree, tags] = await Promise.all([everyPage((query) => outcome(api.GET("/api/v1/legacy-label-map", { params: { query } }))), loadTree(api), loadTags(api)]);
  const rows = parsed(sent, readLegacy);
  if (isFailure(rows)) {
    return rows;
  }
  if (isFailure(tree)) {
    return tree;
  }
  return isFailure(tags) ? tags : { ...tree, rows, tags: tags.items };
}
