import { listed, num, record, text, type Row } from "./json.ts";

/** How far a card statement is covered, as the engine names it. */
const STATUSES = ["missing_debit", "debit_mismatch", "lines_missing", "reconciled"] as const;

type StatementStatus = (typeof STATUSES)[number];

/** One statement of a credit card. */
export interface CardStatement {
  readonly id: string;
  readonly accountId: string;
  readonly accountName: string;
  /** The import whose lines may still wait, or empty. */
  readonly batchId: string;
  readonly from: string;
  readonly to: string;
  /** Empty when the statement has no date to pay. */
  readonly due: string;
  readonly previousMinor: number;
  readonly purchasesMinor: number;
  readonly paymentsMinor: number;
  readonly newMinor: number;
  /** What the bank takes, above zero. */
  readonly debitedMinor: number;
  readonly cashbackMinor: number | null;
  readonly status: StatementStatus;
  /** The debit minus what the statement prints. Null without a debit. */
  readonly debitDifferenceMinor: number | null;
  /** The registered lines minus what the statement prints. */
  readonly linesDifferenceMinor: number;
  readonly lineCount: number;
  readonly pendingCount: number;
  readonly pendingMinor: number;
}

/** A registered line that the file of a statement prints. */
export interface StatementLine {
  readonly id: string;
  readonly date: string;
  readonly description: string;
  readonly amountMinor: number;
  readonly cashbackMinor: number | null;
}

/** The bank line that pays a statement. */
interface StatementDebit {
  readonly id: string;
  readonly accountName: string;
  readonly date: string;
  readonly merchant: string;
  readonly amountMinor: number;
}

export interface StatementDetail extends CardStatement {
  readonly lines: readonly StatementLine[];
  /** Null when no line pays it yet. */
  readonly debit: StatementDebit | null;
}

/** A credit card that can have statements. */
export interface CreditCard {
  readonly id: string;
  readonly name: string;
}

export interface StatementQuery {
  /** `YYYY`. */
  readonly year: string;
  /** The id of a card. Empty for every card. */
  readonly card: string;
}

const BASE = "/statements";
const YEAR = /^\d{4}$/u;
const ID = /^[\w-]{1,64}$/u;

/** The year and the card of an address. */
export function statementQuery(path: string, now: Date): StatementQuery {
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  const year = query.get("year") ?? "";
  const card = query.get("card") ?? "";
  return { year: YEAR.test(year) && Number(year) >= 1900 ? year : String(now.getFullYear()), card: ID.test(card) ? card : "" };
}

/** The list for a year. */
export function statementsHref({ year, card }: StatementQuery): string {
  return `${BASE}?${new URLSearchParams({ year, ...(card === "" ? {} : { card }) }).toString()}`;
}

/** One statement, with the list to go back to. */
export function statementHref(id: string, query: StatementQuery): string {
  return statementsHref(query).replace(BASE, `${BASE}/${id}`);
}

/** The id in `/statements/:id`, or an empty string on the list. */
export function statementId(path: string): string {
  const [bare = ""] = path.split("?");
  return bare.startsWith(`${BASE}/`) ? decodeURIComponent(bare.slice(BASE.length + 1)) : "";
}

/** One page of statements. A broken row is left out. */
export function readStatements(value: unknown): readonly CardStatement[] | null {
  const items = record(value)?.items;
  return Array.isArray(items) ? listed(items, readStatement) : null;
}

/** One statement with its lines and its debit. */
export function readStatementDetail(value: unknown): StatementDetail | null {
  const row = record(value);
  const statement = row === null ? null : readStatement(row);
  if (row === null || statement === null || !Array.isArray(row.lines)) {
    return null;
  }
  const debit = record(row.debit);
  return { ...statement, lines: listed(row.lines, readLine), debit: debit === null ? null : readDebit(debit) };
}

/** The accounts that are credit cards. */
export function readCards(value: unknown): readonly CreditCard[] | null {
  const items = record(value)?.items;
  return Array.isArray(items)
    ? listed(items, (row) => row.kind === "credit_card" ? { id: text(row.id), name: text(row.name) } : null)
    : null;
}

/** The ids of the accounts that can pay a card. The engine takes a debit from no other kind. */
export function readPayers(value: unknown): readonly string[] | null {
  const items = record(value)?.items;
  return Array.isArray(items) ? listed(items, (row) => row.kind === "checking" ? text(row.id) : null) : null;
}

/** The amounts that every statement has, by their name in the document. */
const AMOUNTS = {
  previousMinor: "previous_balance_minor",
  purchasesMinor: "purchases_minor",
  paymentsMinor: "payments_minor",
  newMinor: "new_balance_minor",
  debitedMinor: "amount_debited_minor",
  linesDifferenceMinor: "lines_difference_minor",
  lineCount: "line_count",
  pendingCount: "pending_count",
  pendingMinor: "pending_minor",
} as const;

type Amounts = Readonly<Record<keyof typeof AMOUNTS, number>>;

/** Null when one of them is missing, because a zero would say that nothing is open. */
function readAmounts(row: Row): Amounts | null {
  const found = Object.entries(AMOUNTS).map(([name, key]) => [name, num(row[key])] as const);
  return found.some(([, value]) => value === null) ? null : Object.fromEntries(found) as Amounts;
}

function readStatement(row: Row): CardStatement | null {
  const status = STATUSES.find((item) => item === row.status);
  const amounts = readAmounts(row);
  if (status === undefined || amounts === null || text(row.id) === "") {
    return null;
  }
  return {
    ...amounts,
    id: text(row.id),
    accountId: text(row.account_id),
    accountName: text(row.account_name),
    batchId: text(row.batch_id),
    from: text(row.period_start),
    to: text(row.period_end),
    due: text(row.due_date),
    cashbackMinor: num(row.cashback_reported_minor),
    status,
    debitDifferenceMinor: num(row.debit_difference_minor),
  };
}

function readLine(row: Row): StatementLine | null {
  const amount = num(row.amount_minor);
  return amount === null || text(row.txn_id) === "" ? null : {
    id: text(row.txn_id),
    date: text(row.value_date),
    description: text(row.description),
    amountMinor: amount,
    cashbackMinor: num(row.cashback_minor),
  };
}

function readDebit(row: Row): StatementDebit | null {
  const amount = num(row.amount_minor);
  return amount === null ? null : {
    id: text(row.txn_id),
    accountName: text(row.account_name),
    date: text(row.value_date),
    merchant: text(row.merchant_key),
    amountMinor: amount,
  };
}
