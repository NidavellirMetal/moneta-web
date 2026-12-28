import { readWhy, type ProposalWhy } from "./reviewWhy.ts";
import { ratioShares } from "./split.ts";
import { labelText, partSource, type CodedChoice, type PartSource } from "./txnRead.ts";

/** One proposed part. Codes are what confirm sends back. */
export interface ReviewPart {
  readonly scopeCode: string;
  readonly categoryCode: string;
  readonly subcategoryCode: string | null;
  readonly beneficiaryId: string | null;
  readonly tags: readonly string[];
  readonly amountMinor: number;
  readonly note: string | null;
  readonly source: PartSource;
}

/** Confidence the engine stored on the staged row. */
export type ConfidenceBand = "high" | "medium" | "low" | "";

/** One staged line. A group shares `groupId` and is decided together. */
export interface ReviewCard {
  readonly id: string;
  readonly groupId: string | null;
  readonly description: string;
  readonly valueDate: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly hash: string;
  readonly band: ConfidenceBand;
  readonly defaultScope: boolean;
  readonly duplicateOf: string | null;
  readonly parts: readonly ReviewPart[];
  /** Why a line was put aside, or an empty string. */
  readonly skipReason?: string;
  /** The purchase whose labels this fee takes. Absent when a person gave the fee its own. */
  readonly followsId?: string | undefined;
  /** The import that brought the line. */
  readonly batchId?: string;
  /** Lines of this merchant are often split. */
  readonly splitHint?: boolean;
  /** Null once the engine sent another proposal without saying why. */
  readonly why?: ProposalWhy | null;
}

const HASH = 64;

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return 0;
  }
  return value;
}

/** The batch named in `/review?batch=`, or an empty string. */
export function reviewBatch(path: string): string {
  const mark = path.indexOf("?");
  if (mark < 0) {
    return "";
  }
  return new URLSearchParams(path.slice(mark)).get("batch") ?? "";
}

/** One card per confirmation group, in list order. */
export function heads(cards: readonly ReviewCard[]): readonly ReviewCard[] {
  const seen = new Set<string>();
  const found: ReviewCard[] = [];
  for (const card of cards) {
    const key = card.groupId ?? card.id;
    if (!seen.has(key)) {
      seen.add(key);
      found.push(card);
    }
  }
  return found;
}

/** The selected rows, in page order. */
export function chosenCards(cards: readonly ReviewCard[], ids: ReadonlySet<string>): readonly ReviewCard[] {
  return cards.filter((item) => ids.has(item.id));
}

/** A bulk confirm needs a complete group, a hash, and a matching split, at most one page. */
export function selectionReady(cards: readonly ReviewCard[], ids: ReadonlySet<string>): boolean {
  const chosen = cards.filter((item) => ids.has(item.id));
  if (chosen.length === 0 || chosen.length > 200 || chosen.length !== ids.size) {
    return false;
  }
  return chosen.every((item) => canConfirm(item) && groupIds(cards, item.id).every((id) => ids.has(id)));
}

/** Every id decided with this row. A row without a group is alone. */
export function groupIds(cards: readonly ReviewCard[], id: string): readonly string[] {
  const card = cards.find((item) => item.id === id);
  if (card === undefined) {
    return [];
  }
  if (card.groupId === null) {
    return [card.id];
  }
  return cards.filter((item) => item.groupId === card.groupId).map((item) => item.id);
}

/** Confirm needs a stored hash, a scope on every part, and a zero remainder. */
export function canConfirm(card: ReviewCard): boolean {
  if (card.hash.length !== HASH || card.parts.length === 0) {
    return false;
  }
  if (card.parts.some((part) => part.scopeCode.length === 0 || part.categoryCode.length === 0)) {
    return false;
  }
  return sum(card.parts) === card.amountMinor;
}

/** True when the draft still matches the proposal the hash covers. */
export function sameDraft(left: ReviewCard, right: ReviewCard): boolean {
  return left.hash === right.hash && sameParts(left, right);
}

/** True when both lines have the same labels and amounts. */
export function sameParts(left: ReviewCard, right: ReviewCard): boolean {
  return left.parts.length === right.parts.length && left.parts.every((part, index) => samePart(part, right.parts[index]));
}

/** Pending rows. A row without an id is dropped. */
export function readReviewPage(value: unknown, status = "pending"): readonly ReviewCard[] {
  const body = record(value);
  if (body === null || !Array.isArray(body.items)) {
    return [];
  }
  const found: ReviewCard[] = [];
  for (const item of body.items) {
    const card = readCard(item, status);
    if (card !== null) {
      found.push(card);
    }
  }
  return found;
}

/** The labels that a card can change. */
export type Labels = Partial<Pick<ReviewPart, "scopeCode" | "categoryCode" | "subcategoryCode">>;

/** The parts with the labels of one of them changed. The person chose it, and a subcategory belongs to its category. */
export function withLabels(parts: readonly ReviewPart[], index: number, labels: Labels): readonly ReviewPart[] {
  return parts.map((part, at) => at !== index ? part : {
    ...part,
    ...(labels.categoryCode === undefined || labels.categoryCode === part.categoryCode ? {} : { subcategoryCode: null }),
    ...labels,
    source: "manual",
  });
}

/**
 * A purchase with other parts, and its fees as they will be. The engine gives
 * them the same labels in the same ratio when the purchase is saved. A fee that
 * a person edits by itself, because its purchase is no longer pending, stops
 * following it: only a line that does not follow is saved.
 */
export function withParts(cards: readonly ReviewCard[], card: ReviewCard, parts: readonly ReviewPart[]): readonly ReviewCard[] {
  return [{ ...card, followsId: undefined, parts }, ...cards.filter((item) => item.followsId === card.id).map((fee) => ({ ...fee, parts: copied(fee, parts) }))];
}

function copied(fee: ReviewCard, parts: readonly ReviewPart[]): readonly ReviewPart[] {
  const from = parts.filter((part) => part.amountMinor !== 0);
  const shares = ratioShares(fee.amountMinor, from.map((part) => Math.abs(part.amountMinor)));
  return from.length === 0 ? fee.parts : from.map((part, index) => ({
    ...part,
    beneficiaryId: null,
    tags: [],
    amountMinor: shares[index] ?? 0,
    note: null,
    source: "inherited",
  }));
}

/** The label for a code, or the code when the catalog has no row. */
export function codeLabel(choices: readonly CodedChoice[], code: string, locale: "pt-PT" | "en"): string {
  const found = choices.find((choice) => choice.code === code);
  if (found === undefined) {
    return code;
  }
  return labelText(found.label, locale);
}

/** Swap in the proposal a 409 returned. The parsed line stays. */
export function applyProposal(card: ReviewCard, proposal: unknown): ReviewCard | null {
  const body = record(proposal);
  if (body === null || text(body.hash).length !== HASH) {
    return null;
  }
  return {
    ...card,
    ...proposed(body),
    why: null,
    hash: text(body.hash),
    band: bandOf(body.band).length === 0 ? card.band : bandOf(body.band),
  };
}

/** The proposal object on a problem body, when the engine sent one. */
export function proposalOf(value: unknown): unknown {
  const body = record(value);
  if (body === null) {
    return null;
  }
  return body.proposal ?? null;
}

/** What a proposal says of its line, wherever it came from. */
function proposed(proposal: Record<string, unknown>): Pick<ReviewCard, "defaultScope" | "duplicateOf" | "parts" | "splitHint"> {
  return {
    defaultScope: proposal.default_scope === true,
    duplicateOf: text(proposal.possible_duplicate_of) || null,
    parts: readParts(proposal.allocations),
    splitHint: proposal.needs_split_hint === true,
  };
}

function samePart(left: ReviewPart, right: ReviewPart | undefined): boolean {
  if (right === undefined) {
    return false;
  }
  return left.scopeCode === right.scopeCode
    && left.categoryCode === right.categoryCode
    && left.subcategoryCode === right.subcategoryCode
    && left.amountMinor === right.amountMinor;
}

function sum(parts: readonly ReviewPart[]): number {
  let total = 0;
  for (const part of parts) {
    total += part.amountMinor;
  }
  return total;
}

function readCard(value: unknown, status: string): ReviewCard | null {
  const body = record(value);
  if (body === null || text(body.id).length === 0 || differs(body.status, status)) {
    return null;
  }
  const parsed = record(body.parsed) ?? {};
  const proposal = record(body.proposal) ?? {};
  return {
    ...proposed(proposal),
    id: text(body.id),
    groupId: text(body.group_id) || null,
    description: text(parsed.description),
    valueDate: text(parsed.value_date),
    amountMinor: num(parsed.amount_minor),
    currency: text(parsed.currency),
    hash: text(body.proposal_hash),
    band: bandOf(body.confidence_band),
    skipReason: text(body.skip_reason),
    batchId: text(body.batch_id),
    why: readWhy(body.explanation),
    followsId: body.edited === true ? undefined : purchaseOf(proposal),
  };
}

/** The purchase of a conversion fee, when both are in the inbox. */
function purchaseOf(proposal: Record<string, unknown>): string | undefined {
  return text(record(proposal.link)?.parent_row_id) || undefined;
}

/** A group arrives whole, so it can bring a member of another status. */
function differs(status: unknown, wanted: string): boolean {
  return typeof status === "string" && status !== wanted;
}

function readParts(value: unknown): readonly ReviewPart[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const found: ReviewPart[] = [];
  for (const item of value) {
    const part = readPart(item);
    if (part !== null) {
      found.push(part);
    }
  }
  return found;
}

function readPart(value: unknown): ReviewPart | null {
  const body = record(value);
  if (body === null) {
    return null;
  }
  const note = text(body.note);
  const beneficiary = text(body.beneficiary_id);
  const subcategory = text(body.subcategory_code);
  return {
    scopeCode: text(body.scope_code),
    categoryCode: text(body.category_code),
    subcategoryCode: subcategory.length === 0 ? null : subcategory,
    beneficiaryId: beneficiary.length === 0 ? null : beneficiary,
    tags: strings(body.tags),
    amountMinor: num(body.amount_minor),
    note: note.length === 0 ? null : note,
    source: partSource(text(body.source)),
  };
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

function bandOf(value: unknown): ConfidenceBand {
  if (value === "high" || value === "medium" || value === "low") {
    return value;
  }
  return "";
}

/** Pending count for one batch, or for every batch when the id is empty. */
export function batchPending(value: unknown, batchId: string): number {
  const body = record(value);
  if (body === null || !Array.isArray(body.batches)) {
    return 0;
  }
  let total = 0;
  for (const item of body.batches) {
    total += batchCount(item, batchId);
  }
  return total;
}

/** Whether the engine is still working out proposals for one batch, or for any when the id is empty. */
export function refreshWaits(value: unknown, batchId: string): boolean {
  const body = record(value);
  if (batchId === "") {
    return body?.refresh_pending === true;
  }
  const batches: readonly unknown[] = Array.isArray(body?.batches) ? body.batches : [];
  return batches.some((item) => {
    const batch = record(item);
    return batch?.batch_id === batchId && batch.refresh_pending === true;
  });
}

function batchCount(value: unknown, batchId: string): number {
  const body = record(value);
  if (body === null) {
    return 0;
  }
  if (batchId.length > 0 && text(body.batch_id) !== batchId) {
    return 0;
  }
  return num(body.count);
}
