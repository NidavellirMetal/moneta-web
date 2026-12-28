/** The condition tree of a rule while a person edits it. The root is always a group. */

export const FIELDS = ["description", "merchant", "amount", "sign"] as const;

export type Field = (typeof FIELDS)[number];

const TEXT_OPS = ["contains", "equals", "starts_with", "ends_with", "regex"] as const;

const AMOUNT_OPS = ["eq", "lt", "lte", "gt", "gte", "between"] as const;

const SIGN_OP = "is";

/** How a condition compares its field. */
type Op = (typeof TEXT_OPS)[number] | (typeof AMOUNT_OPS)[number] | typeof SIGN_OP;

/** The engine refuses a condition that is deeper than this, or a rule with more conditions. */
export const MOST_DEPTH = 4;
const MOST_LEAVES = 20;

export interface Leaf {
  readonly kind: "leaf";
  readonly id: string;
  readonly field: Field;
  readonly op: string;
  /** What the person wrote. An amount is in minor units, and two of them have a comma between. */
  readonly value: string;
  readonly negated: boolean;
}

export interface Group {
  readonly kind: "group";
  readonly id: string;
  readonly mode: "all" | "any";
  readonly negated: boolean;
  readonly children: readonly Node[];
}

export type Node = Leaf | Group;

/** One change of the tree. */
export type TreeEvent =
  | { readonly type: "mode"; readonly id: string; readonly mode: "all" | "any" }
  | { readonly type: "add"; readonly parentId: string; readonly id: string }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "leaf"; readonly id: string; readonly field?: Field; readonly op?: string; readonly value?: string }
  | { readonly type: "negate"; readonly id: string }
  | { readonly type: "wrap"; readonly id: string; readonly groupId: string };

/** Operators the field accepts. */
export function opsFor(field: Field): readonly Op[] {
  if (field === "amount") {
    return AMOUNT_OPS;
  }
  if (field === "sign") {
    return [SIGN_OP];
  }
  return TEXT_OPS;
}

/** The level of a node, or null for an id that is not in the tree. A `not` is a level before its node. */
function depthOf(root: Group, id: string): number | null {
  return findDepth(root, id, 1);
}

/** The level of the group or the condition itself, which is one more behind a `not`. */
export function bodyDepth(node: Node, depth: number): number {
  return node.negated ? depth + 1 : depth;
}

/** True when a child leaf still fits under this parent. */
export function canAdd(root: Group, parentId: string): boolean {
  const depth = depthOf(root, parentId);
  return depth !== null && depth < MOST_DEPTH && leaves(root) < MOST_LEAVES;
}

function leaves(node: Node): number {
  return node.kind === "leaf" ? 1 : node.children.reduce((sum, child) => sum + leaves(child), 0);
}

/** True when wrapping this node in `not` still fits. */
export function canNegate(root: Group, id: string): boolean {
  const depth = depthOf(root, id);
  const node = findNode(root, id);
  return depth !== null && node !== null && depth + height({ ...node, negated: false }) <= MOST_DEPTH;
}

/** True when this node can move into a new group. */
export function canWrap(root: Group, id: string): boolean {
  return id !== root.id && findNode(root, id)?.negated === false && canNegate(root, id);
}

/** How many levels a node takes. */
function height(node: Node): number {
  const inside = node.kind === "leaf" ? 0 : Math.max(0, ...node.children.map(height));
  return bodyDepth(node, 1) + inside;
}

/** The tree after one change. A change that does not fit leaves it as it is. */
export function nextRoot(root: Group, event: TreeEvent): Group {
  if (event.type === "mode") {
    return setMode(root, event.id, event.mode);
  }
  if (event.type === "add") {
    return addLeaf(root, event.parentId, event.id);
  }
  if (event.type === "remove") {
    return removeNode(root, event.id);
  }
  if (event.type === "leaf") {
    return setLeaf(root, event);
  }
  if (event.type === "negate") {
    return toggleNegate(root, event.id);
  }
  return wrapNode(root, event.id, event.groupId);
}

function setMode(root: Group, id: string, mode: "all" | "any"): Group {
  const edited = mapNode(root, id, (node) => (node.kind === "group" ? { ...node, mode } : node));
  return edited.kind === "group" ? edited : root;
}

function addLeaf(root: Group, parentId: string, id: string): Group {
  if (!canAdd(root, parentId) || id === "" || findNode(root, id) !== null) {
    return root;
  }
  const edited = mapNode(root, parentId, (node) => {
    if (node.kind !== "group") {
      return node;
    }
    return { ...node, children: [...node.children, leaf(id, "description", "contains", "")] };
  });
  return edited.kind === "group" ? edited : root;
}

function removeNode(root: Group, id: string): Group {
  if (id === root.id) {
    return root;
  }
  const edited = dropNode(root, id);
  return edited !== null && edited.kind === "group" ? edited : root;
}

function setLeaf(root: Group, event: { readonly id: string; readonly field?: Field; readonly op?: string; readonly value?: string }): Group {
  const edited = mapNode(root, event.id, (node) => {
    if (node.kind !== "leaf") {
      return node;
    }
    return applyLeaf(node, event);
  });
  return edited.kind === "group" ? edited : root;
}

function applyLeaf(node: Leaf, event: { readonly field?: Field; readonly op?: string; readonly value?: string }): Leaf {
  const field = event.field ?? node.field;
  return { ...node, field, op: leafOp(node, event, field), value: leafValue(node, event) };
}

function leafOp(node: Leaf, event: { readonly field?: Field; readonly op?: string }, field: Field): string {
  const ops = opsFor(field);
  const fallback = ops[0] ?? node.op;
  const requested = event.field !== undefined ? fallback : event.op ?? node.op;
  return ops.find((op) => op === requested) ?? fallback;
}

function leafValue(node: Leaf, event: { readonly field?: Field; readonly value?: string }): string {
  if (event.field !== undefined) {
    return "";
  }
  return event.value ?? node.value;
}

function toggleNegate(root: Group, id: string): Group {
  const node = findNode(root, id);
  if (node === null) {
    return root;
  }
  if (!node.negated && !canNegate(root, id)) {
    return root;
  }
  const edited = mapNode(root, id, (current) => ({ ...current, negated: !current.negated }));
  return edited.kind === "group" ? edited : root;
}

function wrapNode(root: Group, id: string, groupId: string): Group {
  if (!canWrap(root, id) || groupId === "" || findNode(root, groupId) !== null) {
    return root;
  }
  const edited = mapNode(root, id, (node) => group(groupId, "all", [{ ...node, negated: false }]));
  return edited.kind === "group" ? edited : root;
}

function mapNode(node: Node, id: string, edit: (node: Node) => Node): Node {
  if (node.id === id) {
    return edit(node);
  }
  if (node.kind === "leaf") {
    return node;
  }
  return { ...node, children: node.children.map((child) => mapNode(child, id, edit)) };
}

/** The node without one of its nodes. A group that has none left goes too. */
function dropNode(node: Node, id: string): Node | null {
  if (node.id === id) {
    return null;
  }
  if (node.kind === "leaf") {
    return node;
  }
  const children = node.children.map((child) => dropNode(child, id)).filter((child) => child !== null);
  return children.length === 0 ? null : { ...node, children };
}

function findNode(node: Node, id: string): Node | null {
  if (node.id === id) {
    return node;
  }
  if (node.kind === "leaf") {
    return null;
  }
  for (const child of node.children) {
    const found = findNode(child, id);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

function findDepth(node: Node, id: string, depth: number): number | null {
  const level = bodyDepth(node, depth);
  if (node.id === id) {
    return level;
  }
  if (node.kind === "leaf") {
    return null;
  }
  for (const child of node.children) {
    const found = findDepth(child, id, level + 1);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

export function leaf(id: string, field: Field, op: string, value: string): Leaf {
  return { kind: "leaf", id, field, op, value, negated: false };
}

export function group(id: string, mode: "all" | "any", children: readonly Node[]): Group {
  return { kind: "group", id, mode, negated: false, children };
}
