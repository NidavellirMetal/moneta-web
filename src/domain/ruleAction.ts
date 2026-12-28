/** What a rule does with a line, while a person edits it. */

const CODE = /^[a-z][a-z0-9_]{0,63}$/;

/** The labels of one part. They have the names of the shared part fields. */
interface Labels {
  readonly scope: string;
  readonly category: string;
  readonly subcategory: string | null;
  readonly beneficiaryId: string | null;
  readonly tags: readonly string[];
}

interface ClassifyAction extends Labels {
  readonly type: "classify";
}

interface TagAction {
  readonly type: "tag";
  readonly tags: readonly string[];
}

interface SplitAction {
  readonly type: "split";
  readonly templateId: string;
}

export type Action = ClassifyAction | TagAction | SplitAction;

export type ActionEvent =
  | { readonly type: "action"; readonly action: Action["type"] }
  | { readonly type: "labels"; readonly labels: Partial<Labels> }
  | { readonly type: "template"; readonly value: string };

/** No labels yet. */
export const NO_LABELS: ClassifyAction = { type: "classify", scope: "", category: "", subcategory: null, beneficiaryId: null, tags: [] };

/** The action after one change. A change for another kind of action leaves it as it is. */
export function nextAction(action: Action, event: ActionEvent): Action {
  if (event.type === "action") {
    return event.action === action.type ? action : switched(event.action, action);
  }
  if (event.type === "template") {
    return action.type === "split" ? { ...action, templateId: event.value } : action;
  }
  return labelled(action, event.labels);
}

/** The tags stay when both kinds have them. */
function switched(type: Action["type"], before: Action): Action {
  const tags = before.type === "split" ? [] : before.tags;
  if (type === "split") {
    return { type, templateId: "" };
  }
  return type === "tag" ? { type, tags } : { ...NO_LABELS, tags };
}

/** A subcategory belongs to one category, so another category drops it. */
function labelled(action: Action, labels: Partial<Labels>): Action {
  if (action.type === "split") {
    return action;
  }
  if (action.type === "tag") {
    return { ...action, tags: labels.tags ?? action.tags };
  }
  const moved = labels.category !== undefined && labels.category !== action.category;
  return { ...action, ...(moved ? { subcategory: null } : {}), ...labels };
}

/** The action document, or null when a label is missing. */
export function actionOf(action: Action): Record<string, unknown> | null {
  if (action.type === "split") {
    return action.templateId === "" ? null : { type: "split", template_id: action.templateId };
  }
  const tags = [...action.tags];
  if (action.type === "tag") {
    return tags.length === 0 ? null : { type: "tag", tags };
  }
  return CODE.test(action.category) ? classifyOf(action) : null;
}

/** A label that was left open is not in the document. */
function classifyOf({ category, scope, subcategory, beneficiaryId, tags }: Labels): Record<string, unknown> {
  return {
    type: "classify",
    category_code: category,
    ...(scope === "" ? {} : { scope_code: scope }),
    ...(subcategory === null ? {} : { subcategory_code: subcategory }),
    ...(beneficiaryId === null ? {} : { beneficiary_id: beneficiaryId }),
    tags: [...tags],
  };
}

/** The action of a stored rule, or null for one that is not known here. */
export function parseAction(value: unknown): Action | null {
  const body = record(value);
  if (body.type === "tag") {
    return { type: "tag", tags: strings(body.tags) };
  }
  if (body.type === "split" && typeof body.template_id === "string") {
    return { type: "split", templateId: body.template_id };
  }
  if (body.type !== "classify" || typeof body.category_code !== "string") {
    return null;
  }
  return {
    type: "classify",
    scope: textOrNull(body.scope_code) ?? "",
    category: body.category_code,
    subcategory: textOrNull(body.subcategory_code),
    beneficiaryId: textOrNull(body.beneficiary_id),
    tags: strings(body.tags),
  };
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {};
}
