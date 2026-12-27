import type { Client } from "openapi-fetch";

import { isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import { readShares, readTemplate, readTemplates, type SplitTemplate, type TemplatePart, type TemplateShare } from "../domain/templates.ts";
import type { components, paths } from "../generated/schema.ts";

/** The parts to try: those of a saved template, or a draft. */
type TemplateSource = { readonly id: string } | { readonly parts: readonly TemplatePart[] };

export interface TemplateActions {
  readonly list: () => Promise<{ readonly rows: readonly SplitTemplate[] } | Failure>;
  /** Without an id, a new template. */
  readonly save: (id: string | null, name: string, parts: readonly TemplatePart[]) => Promise<SplitTemplate | Failure>;
  /** A template that rules use is refused, unless `disableRules` turns them off. */
  readonly remove: (id: string, disableRules: boolean) => Promise<{ readonly removed: true } | Failure>;
  /** What the parts of one amount would be. Nothing is stored. */
  readonly preview: (amountMinor: number, source: TemplateSource) => Promise<{ readonly shares: readonly TemplateShare[] } | Failure>;
}

export function templateActions(api: Client<paths>): TemplateActions {
  return {
    list: () => loadTemplates(api),
    save: (id, name, parts) => saveTemplate(api, id, name, parts),
    remove: (id, disableRules) => removeTemplate(api, id, disableRules),
    preview: (amountMinor, source) => previewTemplate(api, amountMinor, source),
  };
}

/** Every template, page after page. */
async function loadTemplates(
  api: Client<paths>,
  cursor: string | null = null,
  before: readonly SplitTemplate[] = [],
): Promise<{ readonly rows: readonly SplitTemplate[] } | Failure> {
  const query = { limit: 200, ...(cursor === null ? {} : { cursor }) };
  const page = parsed(await outcome(api.GET("/api/v1/split-templates", { params: { query } })), readTemplates);
  if (isFailure(page)) {
    return page;
  }
  const rows = [...before, ...page.rows];
  return page.next === null || page.next === cursor ? { rows } : loadTemplates(api, page.next, rows);
}

async function saveTemplate(
  api: Client<paths>,
  id: string | null,
  name: string,
  parts: readonly TemplatePart[],
): Promise<SplitTemplate | Failure> {
  const body = { name, parts: parts.map(bodyOf) };
  const sent = id === null
    ? await outcome(api.POST("/api/v1/split-templates", { body }))
    : await outcome(api.PATCH("/api/v1/split-templates/{template_id}", { params: { path: { template_id: id } }, body }));
  return parsed(sent, readTemplate);
}

async function removeTemplate(api: Client<paths>, id: string, disableRules: boolean): Promise<{ readonly removed: true } | Failure> {
  const sent = await outcome(api.DELETE("/api/v1/split-templates/{template_id}", {
    params: { path: { template_id: id }, query: { disable_rules: disableRules } },
  }));
  return sent.kind === "ok" ? { removed: true } : sent;
}

async function previewTemplate(
  api: Client<paths>,
  amountMinor: number,
  source: TemplateSource,
): Promise<{ readonly shares: readonly TemplateShare[] } | Failure> {
  const chosen = "id" in source ? { template_id: source.id } : { parts: source.parts.map(bodyOf) };
  const shares = parsed(await outcome(api.POST("/api/v1/split-templates:preview", { body: { amount_minor: amountMinor, ...chosen } })), readShares);
  return isFailure(shares) ? shares : { shares };
}

type PartBody = components["schemas"]["TemplateBody"]["parts"][number];

function bodyOf(part: TemplatePart): PartBody {
  const labels = {
    scope_code: part.scopeCode,
    category_code: part.categoryCode,
    subcategory_code: part.subcategoryCode,
    beneficiary_id: part.beneficiaryId,
    tags: [...part.tags],
  };
  switch (part.share) {
    case "fixed":
      return { ...labels, part: "fixed", minor: part.value };
    case "percent":
      return { ...labels, part: "percent", bp: part.value };
    case "ratio":
      return { ...labels, part: "ratio", weight: part.value };
    case "remainder":
      return { ...labels, part: "remainder" };
  }
}
