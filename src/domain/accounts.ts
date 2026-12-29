import { listed, num, record, text, type Row } from "./json.ts";
import { codeFor, type LabelBody } from "./taxonomy.ts";
import type { Bilingual } from "./txnRead.ts";

export const ACCOUNT_KINDS = ["checking", "credit_card", "cash", "investment", "external"] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_TABS = ["accounts", "members", "shares"] as const;

type AccountTab = (typeof ACCOUNT_TABS)[number];

const HREF = { accounts: "/accounts", members: "/accounts/members", shares: "/accounts/shares" } as const;

/** The order on the page. The engine sorts each of them by a random id. */
const byName = (a: string, b: string) => a.localeCompare(b, "pt-PT");

export const accountsInOrder = (accounts: readonly Account[]): readonly Account[] => [...accounts].sort((a, b) => byName(a.name, b.name));

/** The adults first. */
export const membersInOrder = (members: readonly Member[]): readonly Member[] =>
  [...members].sort((a, b) => Number(a.kind === "child") - Number(b.kind === "child") || byName(a.name, b.name));

/** The joint one first. */
export const scopesInOrder = (scopes: readonly Scope[]): readonly Scope[] =>
  [...scopes].sort((a, b) => Number(b.joint) - Number(a.joint) || byName(a.label.pt, b.label.pt));

/** The whole of a joint scope, in basis points. */
export const WHOLE = 10_000;

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly kind: AccountKind;
  readonly institution: string;
  readonly currency: string;
  /** Empty when the account has no default scope. */
  readonly scopeId: string;
  /** Empty until a file names the account. */
  readonly last4: string;
  /** Empty while the account is open. */
  readonly closedOn: string;
  /** The merchant of the bank line that pays this card. Empty until a debit sets it. */
  readonly merchantKey: string;
}

export interface Member {
  readonly id: string;
  readonly name: string;
  readonly kind: "adult" | "child";
  readonly settles: boolean;
  /** Pays the joint bills. The other adult transfers a share. */
  readonly pays: boolean;
  readonly active: boolean;
}

export interface Scope {
  readonly id: string;
  readonly code: string;
  readonly label: Bilingual;
  readonly joint: boolean;
  /** Empty for a joint scope. */
  readonly memberId: string;
}

interface Share {
  readonly memberId: string;
  readonly bp: number;
  readonly from: string;
}

/** The shares that hold from one day, until the next one. */
export interface ShareSet {
  readonly from: string;
  readonly parts: readonly Share[];
}

/** What the form of an account holds. */
export interface AccountDraft {
  readonly name: string;
  readonly kind: AccountKind;
  readonly institution: string;
  readonly currency: string;
  /** Empty for none. */
  readonly scopeCode: string;
  readonly closedOn: string;
  readonly merchantKey: string;
}

export interface AccountCreate {
  readonly name: string;
  readonly kind: AccountKind;
  readonly institution: string;
  readonly currency: string;
  readonly default_scope_code: string | null;
}

/** Only what changed. The engine keeps a field that is left out. */
export interface AccountPatch {
  name?: string;
  kind?: AccountKind;
  institution?: string;
  currency?: string;
  default_scope_code?: string | null;
  closed_on?: string | null;
  settlement_merchant_key?: string | null;
}

export interface MemberBody {
  readonly display_name: string;
  readonly kind: "adult" | "child";
  readonly is_settlement_party: boolean;
  readonly pays_joint: boolean;
}

export interface ScopeBody {
  readonly code: string;
  readonly label: LabelBody;
  readonly kind: "joint" | "personal";
  readonly member_id: string | null;
}

export interface ShareBody {
  readonly member_id: string;
  readonly share_bp: number;
  readonly valid_from: string;
}

export function accountTab(path: string): AccountTab {
  const bare = path.split("?")[0] ?? path;
  return ACCOUNT_TABS.find((tab) => HREF[tab] === bare) ?? "accounts";
}

export function accountsHref(tab: AccountTab): string {
  return HREF[tab];
}

export function readAccounts(value: unknown): readonly Account[] | null {
  return items(value, (row) => {
    const kind = ACCOUNT_KINDS.find((item) => item === row.kind);
    return text(row.id) === "" || kind === undefined ? null : {
      id: text(row.id),
      name: text(row.name),
      kind,
      institution: text(row.institution),
      currency: text(row.currency),
      scopeId: text(row.default_scope_id),
      last4: text(row.identifier_last4),
      closedOn: text(row.closed_on),
      merchantKey: text(row.settlement_merchant_key),
    };
  });
}

export function readMembers(value: unknown): readonly Member[] | null {
  return items(value, (row) => text(row.id) === "" ? null : {
    id: text(row.id),
    name: text(row.display_name),
    kind: row.kind === "child" ? "child" : "adult",
    settles: row.is_settlement_party === true,
    pays: row.pays_joint === true,
    active: row.active === true,
  });
}

export function readScopes(value: unknown): readonly Scope[] | null {
  return items(value, (row) => {
    const label = record(row.label);
    return text(row.id) === "" || text(row.code) === "" ? null : {
      id: text(row.id),
      code: text(row.code),
      label: { pt: text(label?.["pt-PT"]), en: text(label?.en) },
      joint: row.kind === "joint",
      memberId: text(row.member_id),
    };
  });
}

/** The shares of a scope by their first day, the newest first. */
export function readShares(value: unknown): readonly ShareSet[] | null {
  const body = record(value);
  if (!Array.isArray(body?.shares)) {
    return null;
  }
  const parts = listed(body.shares, (row): Share | null => {
    const bp = num(row.share_bp);
    return bp === null || text(row.member_id) === "" || text(row.valid_from) === "" ? null : { memberId: text(row.member_id), bp, from: text(row.valid_from) };
  });
  const days = [...new Set(parts.map((part) => part.from))].sort().reverse();
  return days.map((from) => ({ from, parts: parts.filter((part) => part.from === from) }));
}

function items<T>(value: unknown, read: (row: Row) => T | null): readonly T[] | null {
  const body = record(value);
  return Array.isArray(body?.items) ? listed(body.items, read) : null;
}

/** The engine refuses a file for an account without a default scope. */
export function refusesFiles(account: Account): boolean {
  const imported = account.kind === "checking" || account.kind === "credit_card";
  return imported && account.closedOn === "" && account.scopeId === "";
}

/** The adults without a scope of their own. A line cannot be theirs, and they are not in the settlement. */
export function withoutScope(members: readonly Member[], scopes: readonly Scope[]): readonly Member[] {
  return members.filter((member) => member.kind === "adult" && member.active && !scopes.some((scope) => scope.memberId === member.id));
}

/** The form of an account that exists, or an empty one. */
export function accountDraft(account: Account | null, scopes: readonly Scope[]): AccountDraft {
  return account === null
    ? { name: "", kind: "checking", institution: "", currency: "EUR", scopeCode: "", closedOn: "", merchantKey: "" }
    : {
      name: account.name,
      kind: account.kind,
      institution: account.institution,
      currency: account.currency,
      scopeCode: scopes.find((scope) => scope.id === account.scopeId)?.code ?? "",
      closedOn: account.closedOn,
      merchantKey: account.merchantKey,
    };
}

export function isCurrency(value: string): boolean {
  return /^[A-Z]{3}$/u.test(value);
}

/** The draft as the engine takes it, or null while something is missing. */
export function accountCreate(draft: AccountDraft): AccountCreate | null {
  const [name, institution, currency] = [draft.name.trim(), draft.institution.trim(), draft.currency.trim().toUpperCase()];
  return name === "" || institution === "" || !isCurrency(currency)
    ? null
    : { name, kind: draft.kind, institution, currency, default_scope_code: orNull(draft.scopeCode) };
}

/** What the form changed, or null while something is missing. */
export function accountPatch(before: AccountDraft, draft: AccountDraft): AccountPatch | null {
  const whole = accountCreate(draft);
  if (whole === null) {
    return null;
  }
  return {
    ...(whole.name === before.name ? {} : { name: whole.name }),
    ...(whole.kind === before.kind ? {} : { kind: whole.kind }),
    ...(whole.institution === before.institution ? {} : { institution: whole.institution }),
    ...(whole.currency === before.currency ? {} : { currency: whole.currency }),
    ...nullable(before, draft),
  };
}

function nullable(before: AccountDraft, draft: AccountDraft): AccountPatch {
  return {
    ...(draft.scopeCode === before.scopeCode ? {} : { default_scope_code: orNull(draft.scopeCode) }),
    ...(draft.closedOn === before.closedOn ? {} : { closed_on: orNull(draft.closedOn) }),
    ...(draft.merchantKey === before.merchantKey ? {} : { settlement_merchant_key: orNull(draft.merchantKey) }),
  };
}

function orNull(value: string): string | null {
  return value === "" ? null : value;
}

/** A code for a scope, such as `personal_ana`. */
export function scopeCode(prefix: string, name: string, scopes: readonly Scope[]): string {
  return codeFor(`${prefix} ${name}`, new Set(scopes.map((scope) => scope.code)));
}

/** Basis points of a percentage with up to two decimals, or null. */
export function parsePercent(value: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/u.exec(value.trim());
  if (match === null) {
    return null;
  }
  const bp = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bp > WHOLE ? null : bp;
}

/** The text of a percentage field, such as `33,33`. */
export function percentText(bp: number, locale: "pt-PT" | "en"): string {
  const text = String(bp / 100);
  return locale === "en" ? text : text.replace(".", ",");
}

/** The adults of the settlement, and everyone the present shares name. */
export function sharers(members: readonly Member[], sets: readonly ShareSet[]): readonly Member[] {
  const named = new Set(sets[0]?.parts.map((part) => part.memberId));
  return members.filter((member) => named.has(member.id) || (member.kind === "adult" && member.settles && member.active));
}

/** The set that counts on `day`, or null when all of them start later. */
export function shareSetOn(sets: readonly ShareSet[], day: string): ShareSet | null {
  return sets.find((set) => set.from <= day) ?? null;
}

/** The sum of the typed percentages. A text that is none counts as zero. */
export function shareSum(texts: readonly string[]): number {
  return texts.reduce((sum, value) => sum + (parsePercent(value) ?? 0), 0);
}
