import type { Client } from "openapi-fetch";

import {
  readCards,
  readPayers,
  readStatementDetail,
  readStatements,
  type CardStatement,
  type CreditCard,
  type StatementDetail,
  type StatementQuery,
} from "../domain/statements.ts";
import type { LineQuery } from "../domain/filters.ts";
import type { TxnRow } from "../domain/txnRead.ts";
import type { Page } from "../ui/usePages.ts";
import { loadLines } from "./ledger.ts";
import { failureOf, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

export interface StatementsPage {
  /** The newest first. */
  readonly rows: readonly CardStatement[];
  readonly cards: readonly CreditCard[];
}

/** What the page of the card statements asks the engine to do. */
export interface StatementActions {
  readonly list: (query: StatementQuery) => Promise<StatementsPage | Failure>;
  readonly detail: (id: string) => Promise<StatementDetail | Failure>;
  /** Say which bank line pays the statement. It takes the place of the one that is set. */
  readonly pay: (id: string, txnId: string) => Promise<StatementDetail | Failure>;
  readonly unpay: (id: string) => Promise<Failure | null>;
  /** The money that left a bank account. A line of exactly `debitedMinor` is on the first page, wherever it is in the list. */
  readonly debits: (query: LineQuery, debitedMinor: number) => Promise<Page<TxnRow> | Failure>;
}

export function statementActions(api: Client<paths>): StatementActions {
  return {
    list: (query) => loadStatements(api, query),
    detail: async (id) => parsed(await outcome(api.GET("/api/v1/statements/{statement_id}", { params: { path: { statement_id: id } } })), readStatementDetail),
    pay: async (id, txnId) => parsed(await outcome(api.PUT("/api/v1/statements/{statement_id}/settlement", {
      params: { path: { statement_id: id } },
      body: { txn_id: txnId },
    })), readStatementDetail),
    unpay: async (id) => failureOf(await outcome(api.DELETE("/api/v1/statements/{statement_id}/settlement", { params: { path: { statement_id: id } } }))),
    debits: (query, debitedMinor) => loadDebits(api, query, debitedMinor),
  };
}

async function loadDebits(api: Client<paths>, query: LineQuery, debitedMinor: number): Promise<Page<TxnRow> | Failure> {
  const payers = parsed(await outcome(api.GET("/api/v1/accounts", { params: { query: { limit: 200 } } })), readPayers);
  if (isFailure(payers)) {
    return payers;
  }
  if (payers.length === 0) {
    // Without an account the engine would answer with the lines of all of them.
    return { rows: [], next: null };
  }
  const among = { ...query, account_ids: [...payers] };
  const exact = { ...among, amount_min: -debitedMinor, amount_max: -debitedMinor };
  const [page, same] = await Promise.all([
    loadLines(api, { ...among, amount_max: -1 }),
    query.cursor === undefined && debitedMinor > 0 ? loadLines(api, exact) : { rows: [], next: null },
  ]);
  if (isFailure(page)) {
    return page;
  }
  return isFailure(same) ? same : { ...page, rows: [...same.rows, ...page.rows] };
}

/** One page holds a year: a card has twelve statements in it. */
async function loadStatements(api: Client<paths>, { year, card }: StatementQuery): Promise<StatementsPage | Failure> {
  const [statements, accounts] = await Promise.all([
    outcome(api.GET("/api/v1/statements", { params: { query: { limit: 200, year: Number(year), ...(card === "" ? {} : { account_id: card }) } } })),
    outcome(api.GET("/api/v1/accounts", { params: { query: { limit: 200 } } })),
  ]);
  const rows = parsed(statements, readStatements);
  const cards = parsed(accounts, readCards);
  if (isFailure(rows)) {
    return rows;
  }
  return isFailure(cards) ? cards : { rows, cards };
}
