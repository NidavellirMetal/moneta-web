/** The texts of a sentence, in the language on screen. */
export interface SentenceWords {
  readonly and: string;
  readonly or: string;
  readonly not: (text: string) => string;
  /** One condition. The value is what the engine stores. */
  readonly clause: (field: string, op: string, value: unknown) => string;
}

interface Said {
  readonly text: string;
  /** More than one condition side by side, which needs parentheses beside another. */
  readonly many: boolean;
}

/** The condition of a rule as one sentence. */
export function ruleSentence(match: unknown, words: SentenceWords): string {
  return say(match, words).text;
}

function say(value: unknown, words: SentenceWords): Said {
  const node = record(value);
  if ("not" in node) {
    return { text: words.not(inside(say(node.not, words))), many: false };
  }
  const mode = Array.isArray(node.all) ? "all" : "any";
  const children = node[mode];
  if (Array.isArray(children)) {
    return join(children.map((child) => say(child, words)), mode === "all" ? words.and : words.or);
  }
  return { text: words.clause(name(node.field), name(node.op), node.value), many: false };
}

function join(parts: readonly Said[], word: string): Said {
  const [only] = parts;
  if (parts.length === 1 && only !== undefined) {
    return only;
  }
  return { text: parts.map(inside).join(` ${word} `), many: true };
}

function inside(said: Said): string {
  return said.many ? `(${said.text})` : said.text;
}

function name(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : {};
}
