import type { Client } from "openapi-fetch";

import {
  readCards,
  readStatementDetail,
  readStatements,
  type CardStatement,
  type CreditCard,
  type StatementDetail,
  type StatementQuery,
} from "../domain/statements.ts";
import { loadLines, type LedgerActions } from "./ledger.ts";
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
  readonly lines: LedgerActions["lines"];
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
    lines: (query) => loadLines(api, query),
  };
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
