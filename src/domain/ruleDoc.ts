import { bodyDepth, FIELDS, group, leaf, MOST_DEPTH, opsFor, type Field, type Group, type Leaf, type Node } from "./ruleTree.ts";

export const ROOT = "root";

/** The match document, or null when a value is not acceptable. */
export function matchOf(root: Group): Record<string, unknown> | null {
  return nodeJson(root, 1);
}

/** `not` is a level of its own for the engine. */
function nodeJson(node: Node, depth: number): Record<string, unknown> | null {
  const level = bodyDepth(node, depth);
  if (level > MOST_DEPTH) {
    return null;
  }
  const body = node.kind === "leaf" ? leafJson(node) : groupJson(node, level);
  return body !== null && node.negated ? { not: body } : body;
}

function groupJson(node: Group, depth: number): Record<string, unknown> | null {
  const children = node.children.map((child) => nodeJson(child, depth + 1)).filter((child) => child !== null);
  return children.length === 0 || children.length < node.children.length ? null : { [node.mode]: children };
}

function leafJson(node: Leaf): Record<string, unknown> | null {
  if (node.field === "amount") {
    return amountJson(node);
  }
  if (node.field === "sign") {
    return signJson(node);
  }
  if (node.value.trim() === "" || node.value.length > 200) {
    return null;
  }
  return { field: node.field, op: node.op, value: node.value };
}

function amountJson(node: Leaf): Record<string, unknown> | null {
  if (node.op === "between") {
    return betweenJson(node);
  }
  const value = minor(node.value);
  if (value === null) {
    return null;
  }
  return { field: "amount", op: node.op, value };
}

function betweenJson(node: Leaf): Record<string, unknown> | null {
  const parts = node.value.split(",");
  const low = minor(parts[0] ?? "");
  const high = minor(parts[1] ?? "");
  if (low === null || high === null || parts.length !== 2 || low > high) {
    return null;
  }
  return { field: "amount", op: "between", value: [low, high] };
}

function signJson(node: Leaf): Record<string, unknown> | null {
  if (node.value !== "debit" && node.value !== "credit") {
    return null;
  }
  return { field: "sign", op: "is", value: node.value };
}

/** The tree of a stored condition, or null when this editor cannot show all of it. */
export function parseRoot(value: unknown): Group | null {
  const node = parseNode(value, ROOT);
  if (node === null || node.kind === "group") {
    return node;
  }
  return group(ROOT, "all", [{ ...node, id: `${ROOT}.0` }]);
}

/** Every node gets the place where it was read as its id, so no two are the same. */
function parseNode(value: unknown, id: string): Node | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  if ("not" in body) {
    const inner = parseNode(body.not, id);
    return inner === null || inner.negated ? null : { ...inner, negated: true };
  }
  return parseGroup(body, id) ?? parseLeaf(body, id);
}

function parseGroup(body: Record<string, unknown>, id: string): Group | null {
  const mode = "all" in body ? "all" : "any";
  const items = body[mode];
  if (!Array.isArray(items) || items.length === 0) {
    return null;
  }
  const children = items.map((item, index) => parseNode(item, `${id}.${String(index)}`));
  const read = children.filter((child) => child !== null);
  return read.length === children.length ? group(id, mode, read) : null;
}

function parseLeaf(body: Record<string, unknown>, id: string): Leaf | null {
  const { field } = body;
  const op = isField(field) ? opsFor(field).find((item) => item === body.op) : undefined;
  return isField(field) && op !== undefined ? leaf(id, field, op, valueText(body.value)) : null;
}

function minor(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) {
    return null;
  }
  return Number(value.trim());
}

function valueText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" && Number.isInteger(value)) {
    return String(value);
  }
  if (Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number") {
    return `${String(value[0])},${String(value[1])}`;
  }
  return "";
}

function isField(value: unknown): value is Field {
  return FIELDS.some((field) => field === value);
}

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

/** The pointer that the engine gives a node, such as `/match/all/0/value`, or null for an unknown id. */
export function pointerOf(root: Group, id: string): string | null {
  return pointerIn(root, id, "/match");
}

function pointerIn(node: Node, id: string, at: string): string | null {
  const body = node.negated ? `${at}/not` : at;
  if (node.id === id) {
    return body;
  }
  if (node.kind === "leaf") {
    return null;
  }
  const found = node.children.map((child, index) => pointerIn(child, id, `${body}/${node.mode}/${String(index)}`));
  return found.find((pointer) => pointer !== null) ?? null;
}
