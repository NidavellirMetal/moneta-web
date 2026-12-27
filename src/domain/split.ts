/** One part of a registered line. Amounts are minor units. */
export interface SplitRow {
  readonly key: string;
  readonly amountMinor: number;
  readonly scopeId: string;
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  /** The person the part is for. */
  readonly beneficiaryId: string | null;
  readonly tagNames: readonly string[];
  readonly tagsKnown: boolean;
  readonly note: string;
  readonly source: string;
  readonly percent: number;
}

/** The editor's rows and the line total they must match. */
export interface SplitState {
  readonly total: number;
  readonly rows: readonly SplitRow[];
  readonly nextKey: number;
  /** In percents, a complete set of percents gives the amounts. */
  readonly mode: "amount" | "percent";
}

/** The most parts that the engine takes. */
export const MOST_PARTS = 20;

/** What a person can change on one part. */
type RowEdit =
  | { readonly type: "amount"; readonly key: string; readonly amountMinor: number }
  | { readonly type: "scope"; readonly key: string; readonly scopeId: string }
  | { readonly type: "category"; readonly key: string; readonly categoryId: string }
  | { readonly type: "subcategory"; readonly key: string; readonly subcategoryId: string | null }
  | { readonly type: "beneficiary"; readonly key: string; readonly beneficiaryId: string | null }
  | { readonly type: "tags"; readonly key: string; readonly tagNames: readonly string[] }
  | { readonly type: "note"; readonly key: string; readonly note: string }
  | { readonly type: "percent"; readonly key: string; readonly percent: number };

/** What the editor can do. Saving stays outside this reducer. */
export type SplitEvent =
  | RowEdit
  | { readonly type: "add" }
  | { readonly type: "remove"; readonly key: string }
  | { readonly type: "equal" }
  | { readonly type: "mode"; readonly mode: SplitState["mode"] }
  /** Other parts in place of these, such as those of a template. */
  | { readonly type: "parts"; readonly rows: readonly Omit<SplitRow, "key" | "percent">[] };

export interface ScopeTotal {
  readonly scopeId: string;
  readonly count: number;
  readonly totalMinor: number;
}

/** An integer percent from 0 to 100, or null. */
export function parsePercent(text: string): number | null {
  if (!/^\d{1,3}$/.test(text)) {
    return null;
  }
  const value = Number(text);
  if (value > 100) {
    return null;
  }
  return value;
}

/** Shares of `total` across `count` parts. The first parts take the remainder. */
export function equalShares(total: number, count: number): readonly number[] {
  if (count <= 0) {
    return [];
  }
  const base = Math.trunc(total / count);
  const extra = total - base * count;
  const step = extra < 0 ? -1 : 1;
  const heads = Math.abs(extra);
  const shares: number[] = [];
  for (let index = 0; index < count; index += 1) {
    shares.push(base + (index < heads ? step : 0));
  }
  return shares;
}

/** Turn percents that sum to 100 into minor units. Anything else is refused. */
export function percentShares(total: number, percents: readonly number[]): readonly number[] | null {
  return sum(percents) === 100 ? ratioShares(total, percents) : null;
}

/** Shares of `total` in the ratio of `weights`, by largest remainder. Empty without a weight. */
export function ratioShares(total: number, weights: readonly number[]): readonly number[] {
  const whole = sum(weights);
  if (whole === 0) {
    return [];
  }
  const base = weights.map((weight) => Math.trunc((total * weight) / whole));
  const order = weights.map((weight, index) => ({ index, rest: Math.abs((total * weight) % whole) }));
  order.sort((left, right) => right.rest - left.rest || left.index - right.index);
  return spreadRemainder([...base], order, total - sum(base));
}

function spreadRemainder(
  shares: number[],
  order: readonly { readonly index: number }[],
  left: number,
): number[] {
  const step = left < 0 ? -1 : 1;
  let remaining = left;
  for (const entry of order) {
    if (remaining === 0) {
      return shares;
    }
    const at = entry.index;
    const current = shares[at];
    if (current === undefined) {
      return shares;
    }
    shares[at] = current + step;
    remaining -= step;
  }
  return shares;
}

/** Signed gap between the line and its parts. Zero is a complete split. */
export function remainder(total: number, amounts: readonly number[]): number {
  return total - sum(amounts);
}

/** True when each scope holds the same minor-unit total. */
export function sameScopes(
  before: readonly { readonly scopeId: string; readonly amountMinor: number }[],
  after: readonly { readonly scopeId: string; readonly amountMinor: number }[],
): boolean {
  return scopeKey(before) === scopeKey(after);
}

/** The summary sent when a save moves money between scopes. */
export function scopeSummary(
  rows: readonly { readonly scopeId: string; readonly amountMinor: number }[],
  total: number,
): { readonly byScope: readonly ScopeTotal[]; readonly totalCount: number; readonly totalMinor: number } {
  const buckets = new Map<string, { count: number; totalMinor: number }>();
  const seen = new Set<string>();
  for (const row of rows) {
    const current = buckets.get(row.scopeId) ?? { count: 0, totalMinor: 0 };
    current.totalMinor += row.amountMinor;
    if (!seen.has(row.scopeId)) {
      current.count += 1;
      seen.add(row.scopeId);
    }
    buckets.set(row.scopeId, current);
  }
  const byScope: ScopeTotal[] = [];
  for (const [scopeId, found] of buckets) {
    byScope.push({ scopeId, count: found.count, totalMinor: found.totalMinor });
  }
  return { byScope, totalCount: 1, totalMinor: total };
}

/** Apply one editor event. */
export function reduceSplit(state: SplitState, event: SplitEvent): SplitState {
  switch (event.type) {
    case "add":
      return addRow(state);
    case "remove":
      return removeRow(state, event.key);
    case "equal":
      return { ...withAmounts(state, equalShares(state.total, state.rows.length)), mode: "amount" };
    case "mode":
      return event.mode === "amount" ? { ...state, mode: "amount" } : withPercents(state);
    case "parts":
      return replaceRows(state, event.rows);
    case "percent":
      return applyPercents(editRow(state, event));
    default:
      return editRow(state, event);
  }
}

/** True when the percents do not add up, so the amounts are not theirs. */
export function openPercents(state: SplitState): boolean {
  return state.mode === "percent" && sum(state.rows.map((row) => row.percent)) !== 100;
}

/** Whole percents that say how the total is split now. They add up to 100. */
function percentsOf(total: number, amounts: readonly number[]): readonly number[] {
  if (total === 0) {
    return equalShares(100, amounts.length);
  }
  const base = amounts.map((amount) => Math.trunc((amount * 100) / total));
  const order = amounts.map((amount, index) => ({ index, rest: Math.abs((amount * 100) % total) }));
  order.sort((left, right) => right.rest - left.rest || left.index - right.index);
  return spreadRemainder([...base], order, 100 - sum(base));
}

/** A part keeps the line's sign, or it is zero. */
export function signedLike(total: number, amount: number): boolean {
  if (amount === 0) {
    return true;
  }
  if (total === 0) {
    return false;
  }
  return (amount > 0) === (total > 0);
}

/** The amounts follow the percents once these add up. */
function applyPercents(state: SplitState): SplitState {
  const shares = percentShares(state.total, state.rows.map((row) => row.percent));
  return shares === null ? state : withAmounts(state, shares);
}

/** A new part has the labels of the first one, and takes what is left of the line. */
function addRow(state: SplitState): SplitState {
  if (state.rows.length >= MOST_PARTS) {
    return state;
  }
  const seed = state.rows[0];
  const left = remainder(state.total, state.rows.map((row) => row.amountMinor));
  const row: SplitRow = {
    key: `p${String(state.nextKey)}`,
    amountMinor: signedLike(state.total, left) ? left : 0,
    scopeId: seed?.scopeId ?? "",
    categoryId: seed?.categoryId ?? "",
    subcategoryId: null,
    beneficiaryId: null,
    tagNames: [],
    tagsKnown: true,
    note: "",
    source: MANUAL,
    percent: 0,
  };
  return { ...state, rows: [...state.rows, row], nextKey: state.nextKey + 1 };
}

function removeRow(state: SplitState, key: string): SplitState {
  if (state.rows.length <= 1) {
    return state;
  }
  return applyPercentsIn({ ...state, rows: state.rows.filter((row) => row.key !== key) });
}

function applyPercentsIn(state: SplitState): SplitState {
  return state.mode === "percent" ? applyPercents(state) : state;
}

function replaceRows(state: SplitState, rows: readonly Omit<SplitRow, "key" | "percent">[]): SplitState {
  return {
    ...state,
    mode: "amount",
    nextKey: state.nextKey + rows.length,
    rows: rows.map((row, index) => ({ ...row, key: `p${String(state.nextKey + index)}`, percent: 0 })),
  };
}

function withAmounts(state: SplitState, shares: readonly number[]): SplitState {
  return { ...state, rows: state.rows.map((row, index) => withAmount(row, shares[index] ?? row.amountMinor)) };
}

function withAmount(row: SplitRow, amountMinor: number): SplitRow {
  return row.amountMinor === amountMinor ? row : { ...row, amountMinor, source: MANUAL };
}

function withPercents(state: SplitState): SplitState {
  const percents = percentsOf(state.total, state.rows.map((row) => row.amountMinor));
  return { ...state, mode: "percent", rows: state.rows.map((row, index) => ({ ...row, percent: percents[index] ?? 0 })) };
}

function editRow(state: SplitState, event: RowEdit): SplitState {
  return { ...state, rows: state.rows.map((row) => (row.key === event.key ? applyEdit(row, event) : row)) };
}

/** A person chose it. A later run of the rules leaves such a part alone. */
const MANUAL = "manual";

function applyEdit(row: SplitRow, event: RowEdit): SplitRow {
  if (event.type === "amount") {
    return withAmount(row, event.amountMinor);
  }
  const { type, ...patch } = event;
  return {
    ...row,
    ...patch,
    ...(type === "category" ? { subcategoryId: null } : {}),
    ...(type === "tags" ? { tagsKnown: true } : {}),
    source: type === "note" || type === "percent" ? row.source : MANUAL,
  };
}

function scopeKey(rows: readonly { readonly scopeId: string; readonly amountMinor: number }[]): string {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.scopeId, (totals.get(row.scopeId) ?? 0) + row.amountMinor);
  }
  return [...totals.entries()].sort((left, right) => (left[0] < right[0] ? -1 : 1)).map((entry) => `${entry[0]}=${String(entry[1])}`).join("|");
}

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}
