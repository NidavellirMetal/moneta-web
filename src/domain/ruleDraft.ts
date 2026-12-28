import { nextAction, NO_LABELS, parseAction, type Action, type ActionEvent } from "./ruleAction.ts";
import { matchOf, parseRoot, ROOT } from "./ruleDoc.ts";
import { group, leaf, nextRoot, type Group, type TreeEvent } from "./ruleTree.ts";

/** A rule while a person edits it. */
export interface Draft {
  readonly name: string;
  readonly description: string;
  readonly groupId: string;
  readonly enabled: boolean;
  readonly note: string;
  readonly version: number | null;
  readonly ruleId: string | null;
  /** The place of a stored rule in the order. A test of the draft needs it. */
  readonly priority: number | null;
  /** The suggestion that a new rule answers. Saving the rule accepts it. */
  readonly suggestionId: string | null;
  /** A condition that this editor cannot show. It is saved as it came. */
  readonly stored: Readonly<Record<string, unknown>> | null;
  readonly root: Group;
  readonly action: Action;
}

export type DraftEvent =
  | { readonly type: "text"; readonly field: "name" | "description" | "note" | "groupId"; readonly value: string }
  | { readonly type: "enabled"; readonly value: boolean }
  | ActionEvent
  | TreeEvent;

/** A new rule with one description condition. */
export function blankDraft(): Draft {
  return {
    name: "",
    description: "",
    groupId: "",
    enabled: true,
    note: "",
    version: null,
    ruleId: null,
    priority: null,
    suggestionId: null,
    stored: null,
    root: group(ROOT, "all", [leaf("leaf", "description", "contains", "")]),
    action: NO_LABELS,
  };
}

/** Apply one edit. A condition that cannot be shown ignores the changes of the tree. */
export function reduceDraft(draft: Draft, event: DraftEvent): Draft {
  switch (event.type) {
    case "text":
      return { ...draft, [event.field]: event.value };
    case "enabled":
      return { ...draft, enabled: event.value };
    case "action":
    case "labels":
    case "template":
      return { ...draft, action: nextAction(draft.action, event) };
    default:
      return withRoot(draft, event);
  }
}

function withRoot(draft: Draft, event: TreeEvent): Draft {
  return draft.stored === null ? { ...draft, root: nextRoot(draft.root, event) } : draft;
}

/** The condition to save, or null when a value is missing. */
export function draftMatch(draft: Draft): Readonly<Record<string, unknown>> | null {
  return draft.stored ?? matchOf(draft.root);
}

/** A suggestion draft has a match and an action, and no saved id. */
export function draftFromProposal(value: unknown): Draft | null {
  const body = record(value);
  const parts = body === null ? null : partsOf(body);
  if (body === null || parts === null) {
    return null;
  }
  return { ...blankDraft(), ...parts, suggestionId: text(body.suggestion_id) || null };
}

/** Read a stored rule. */
export function draftFromRule(value: unknown): Draft | null {
  const body = record(value);
  const parts = body === null ? null : partsOf(body);
  const version = whole(body?.version);
  if (body === null || parts === null || version === null || text(body.id) === "") {
    return null;
  }
  return {
    ...blankDraft(),
    ...parts,
    name: text(body.name),
    description: text(body.description),
    groupId: text(body.group_id),
    enabled: body.enabled === true,
    version,
    ruleId: text(body.id),
    priority: whole(body.priority),
  };
}

function partsOf(body: Record<string, unknown>): Pick<Draft, "root" | "stored" | "action"> | null {
  const match = record(body.match);
  const action = parseAction(body.action);
  if (match === null || action === null) {
    return null;
  }
  const root = parseRoot(match);
  return { root: root ?? blankDraft().root, stored: root === null ? match : null, action };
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

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}
