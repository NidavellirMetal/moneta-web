import type { Bilingual } from "./txnRead.ts";

/** Category kinds the engine accepts. */
export const CATEGORY_KINDS = ["expense", "income", "transfer", "investment", "settlement", "withdrawal"] as const;

export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/** Budget classes. An expense is fixed or discretionary. */
export type BudgetClass = "fixed" | "discretionary" | "none";

/** Tag kinds the engine accepts. */
export const TAG_KINDS = ["trip", "event", "project", "person", "other"] as const;

export type TagKind = (typeof TAG_KINDS)[number];

export const TAXONOMY_TABS = ["categories", "tags", "legacy"] as const;

export type TaxonomyTab = (typeof TAXONOMY_TABS)[number];

export interface TaxCategory {
  readonly id: string;
  readonly code: string;
  readonly kind: CategoryKind;
  readonly budget: BudgetClass;
  readonly sort: number;
  readonly active: boolean;
  readonly label: Bilingual;
}

/** A detail of one category. */
export interface TaxSubcategory {
  readonly id: string;
  readonly categoryId: string;
  readonly code: string;
  readonly active: boolean;
  readonly label: Bilingual;
}

export interface TaxTag {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
}

export interface LegacyMap {
  readonly id: string;
  readonly legacyCategory: string;
  readonly legacyLabel: string;
  readonly subcategoryId: string;
  readonly tagIds: readonly string[];
  readonly applied: boolean;
}

export interface LabelBody {
  readonly "pt-PT": string;
  readonly en?: string;
}

/** Categories, tags, or the legacy map. `/categories` is categories. */
export function taxonomyTab(path: string): TaxonomyTab {
  const value = bare(path);
  if (value === "/categories/tags") {
    return "tags";
  }
  if (value === "/categories/legacy") {
    return "legacy";
  }
  return "categories";
}

/** A known tag kind, or other. */
export function tagKind(value: string): TagKind {
  for (const item of TAG_KINDS) {
    if (item === value) {
      return item;
    }
  }
  return "other";
}

/** The address of each part of the page. */
export function taxonomyHref(tab: TaxonomyTab): string {
  return tab === "categories" ? "/categories" : `/categories/${tab}`;
}

/** The greatest place in the order that the engine keeps. */
const LAST = 10_000;

/** A place in the order, or null for a text that is none. */
export function parseSort(value: string): number | null {
  const text = value.trim();
  return /^\d{1,5}$/u.test(text) && Number(text) <= LAST ? Number(text) : null;
}

/** The place after the last category, in steps of ten as the first ones have. */
export function nextSort(categories: readonly TaxCategory[]): number {
  return Math.min(LAST, categories.reduce((last, { sort }) => Math.max(last, sort), 0) + 10);
}

/** The order of the pages and of the colours. */
export function inOrder(categories: readonly TaxCategory[]): readonly TaxCategory[] {
  return [...categories].sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
}

/** A code from a name, such as `personal_ana`. A code that is taken gets a number. */
export function codeFor(name: string, taken: ReadonlySet<string>): string {
  const plain = name.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase().replaceAll(/[^a-z0-9]+/gu, "_").replaceAll(/^_+|_+$/gu, "");
  const base = (/^[a-z]/u.test(plain) ? plain : `c_${plain}`).slice(0, 60);
  let code = base;
  for (let next = 2; taken.has(code); next += 1) {
    code = `${base}_${String(next)}`;
  }
  return code;
}

/** Budgets the kind may use. */
export function budgetsFor(kind: CategoryKind): readonly [BudgetClass, ...BudgetClass[]] {
  if (kind === "expense") {
    return ["fixed", "discretionary"];
  }
  return ["none"];
}

/** English is missing when it was omitted or blank. */
export function missingEnglish(label: Bilingual): boolean {
  return label.en.trim() === "";
}

/** A label body. Blank English is omitted. Blank Portuguese is refused. */
export function labelBody(pt: string, en: string): LabelBody | null {
  const portuguese = pt.trim();
  if (portuguese === "") {
    return null;
  }
  const english = en.trim();
  if (english === "") {
    return { "pt-PT": portuguese };
  }
  return { "pt-PT": portuguese, en: english };
}

/** Categories. A page without `items` is refused. */
export function readCategories(value: unknown): readonly TaxCategory[] | null {
  return rows(value, readCategory);
}

/** The subcategories of one category, and the cursor of the next page. */
export function readSubcategoryPage(value: unknown): { readonly rows: readonly TaxSubcategory[]; readonly next: string | null } | null {
  const found = rows(value, readSubcategory);
  return found === null ? null : { rows: found, next: text(record(value)?.next_cursor) || null };
}

/** Tags. */
export function readTags(value: unknown): readonly TaxTag[] | null {
  return rows(value, readTag);
}

/** Legacy mappings. */
export function readLegacy(value: unknown): readonly LegacyMap[] | null {
  return rows(value, readLegacyRow);
}

/** How many mappings an apply marked. */
export function readApplied(value: unknown): number | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  return num(body.applied);
}

/** Rule names on a `referenced_by_rules` problem. */
export function ruleNames(value: unknown): readonly string[] {
  const body = record(value);
  if (body === null || !Array.isArray(body.rules)) {
    return [];
  }
  return body.rules.flatMap(ruleName);
}

function rows<T>(value: unknown, read: (row: Record<string, unknown>) => T | null): readonly T[] | null {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return null;
  }
  const found: T[] = [];
  for (const item of body.items) {
    const row = record(item);
    const parsed = row === null ? null : read(row);
    if (parsed !== null) {
      found.push(parsed);
    }
  }
  return found;
}

function readCategory(row: Record<string, unknown>): TaxCategory | null {
  const sort = num(row.sort);
  const kind = CATEGORY_KINDS.find((item) => item === row.kind);
  if (typeof row.id !== "string" || typeof row.code !== "string" || sort === null || kind === undefined) {
    return null;
  }
  const classes = budgetsFor(kind);
  return {
    id: row.id,
    code: row.code,
    kind,
    budget: classes.find((item) => item === row.budget_class) ?? classes[0],
    sort,
    active: row.active === true,
    label: labelOf(row.label),
  };
}

function readSubcategory(row: Record<string, unknown>): TaxSubcategory | null {
  if (typeof row.id !== "string" || typeof row.code !== "string") {
    return null;
  }
  return { id: row.id, categoryId: text(row.category_id), code: row.code, active: row.active !== false, label: labelOf(row.label) };
}

function readTag(row: Record<string, unknown>): TaxTag | null {
  if (typeof row.id !== "string" || typeof row.name !== "string" || row.name === "") {
    return null;
  }
  return { id: row.id, name: row.name, kind: text(row.kind) };
}

function readLegacyRow(row: Record<string, unknown>): LegacyMap | null {
  if (typeof row.id !== "string" || typeof row.legacy_category !== "string" || typeof row.legacy_label !== "string") {
    return null;
  }
  return {
    id: row.id,
    legacyCategory: row.legacy_category,
    legacyLabel: row.legacy_label,
    subcategoryId: text(row.subcategory_id),
    tagIds: strings(row.tag_ids),
    applied: row.applied === true,
  };
}

function ruleName(value: unknown): string[] {
  const body = record(value);
  if (body === null || typeof body.name !== "string" || body.name === "") {
    return [];
  }
  return [body.name];
}

function labelOf(value: unknown): Bilingual {
  const body = record(value);
  if (body === null) {
    return { pt: "", en: "" };
  }
  return { pt: text(body["pt-PT"]), en: text(body.en) };
}

function strings(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: string[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      found.push(item);
    }
  }
  return found;
}

function bare(path: string): string {
  return path.split("?")[0] ?? path;
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return null;
  }
  return value;
}
