import type { Client } from "openapi-fetch";

import {
  accountsInOrder,
  membersInOrder,
  readAccounts,
  readMembers,
  readScopes,
  readShares,
  scopesInOrder,
  type Account,
  type AccountCreate,
  type AccountPatch,
  type Member,
  type MemberBody,
  type Scope,
  type ScopeBody,
  type ShareBody,
  type ShareSet,
} from "../domain/accounts.ts";
import type { LabelBody } from "../domain/taxonomy.ts";
import { failureOf, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

export interface HouseholdSetup {
  readonly accounts: readonly Account[];
  readonly members: readonly Member[];
  readonly scopes: readonly Scope[];
}

/** What the page of the accounts and the members asks the engine to do. None of it changes a line. */
export interface AccountActions {
  readonly load: () => Promise<HouseholdSetup | Failure>;
  readonly createAccount: (body: AccountCreate) => Promise<Failure | null>;
  readonly saveAccount: (id: string, body: AccountPatch) => Promise<Failure | null>;
  readonly createMember: (body: MemberBody) => Promise<Failure | null>;
  readonly saveMember: (id: string, body: MemberBody & { readonly active: boolean }) => Promise<Failure | null>;
  readonly createScope: (body: ScopeBody) => Promise<Failure | null>;
  readonly renameScope: (id: string, label: LabelBody) => Promise<Failure | null>;
  readonly shares: (id: string) => Promise<readonly ShareSet[] | Failure>;
  /** The shares take the place of the ones that start on the same day. */
  readonly saveShares: (id: string, shares: readonly ShareBody[]) => Promise<Failure | null>;
}

/** A household has a few of each. */
const ALL = { params: { query: { limit: 200 } } };

export function accountActions(api: Client<paths>): AccountActions {
  return {
    load: () => loadSetup(api),
    createAccount: async (body) => failureOf(await outcome(api.POST("/api/v1/accounts", { body }))),
    saveAccount: async (id, body) => failureOf(await outcome(api.PATCH("/api/v1/accounts/{account_id}", { params: { path: { account_id: id } }, body }))),
    createMember: async (body) => failureOf(await outcome(api.POST("/api/v1/members", { body }))),
    saveMember: async (id, body) => failureOf(await outcome(api.PATCH("/api/v1/members/{member_id}", { params: { path: { member_id: id } }, body }))),
    createScope: async (body) => failureOf(await outcome(api.POST("/api/v1/scopes", { body }))),
    renameScope: async (id, label) => failureOf(await outcome(api.PATCH("/api/v1/scopes/{scope_id}", { params: { path: { scope_id: id } }, body: { label } }))),
    shares: async (id) => parsed(await outcome(api.GET("/api/v1/scopes/{scope_id}/shares", { params: { path: { scope_id: id } } })), readShares),
    saveShares: async (id, shares) => failureOf(await outcome(api.PUT("/api/v1/scopes/{scope_id}/shares", {
      params: { path: { scope_id: id } },
      body: { shares: [...shares] },
    }))),
  };
}

async function loadSetup(api: Client<paths>): Promise<HouseholdSetup | Failure> {
  const [accountPage, memberPage, scopePage] = await Promise.all([
    outcome(api.GET("/api/v1/accounts", ALL)),
    outcome(api.GET("/api/v1/members", ALL)),
    outcome(api.GET("/api/v1/scopes", ALL)),
  ]);
  const accounts = parsed(accountPage, readAccounts);
  const members = parsed(memberPage, readMembers);
  const scopes = parsed(scopePage, readScopes);
  if (isFailure(accounts)) {
    return accounts;
  }
  if (isFailure(members)) {
    return members;
  }
  return isFailure(scopes) ? scopes : { accounts: accountsInOrder(accounts), members: membersInOrder(members), scopes: scopesInOrder(scopes) };
}
