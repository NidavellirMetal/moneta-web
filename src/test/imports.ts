/** Invented imports, and an engine for the import page. */

import type { ImportActions } from "../api/imports.ts";
import { refused } from "../api/outcome.ts";
import type { ImportCatalog, ImportRow } from "../domain/importRead.ts";

export const ACCOUNTS: ImportCatalog["accounts"] = [
  { id: "a1", name: "Conta Casa", currency: "EUR", scoped: true },
  { id: "a2", name: "Conta Ana", currency: "EUR", scoped: false },
];

export function importRow(change: Partial<ImportRow> = {}): ImportRow {
  return {
    id: "b1",
    accountId: "a1",
    accountName: "Conta Casa",
    fileName: "extrato.csv",
    status: "open",
    createdAt: "2026-12-01T10:00:00Z",
    from: "2026-11-01",
    to: "2026-11-30",
    pending: 13,
    confirmed: 230,
    skipped: 7,
    lines: 250,
    possibleDuplicates: 1,
    balance: { count: 0, rows: [] },
    bands: { high: 10, medium: 3, low: 0 },
    refreshing: false,
    ...change,
  };
}

export function importActionsOf(change: Partial<ImportActions> = {}): ImportActions {
  return {
    catalog: () => Promise.resolve({ accounts: ACCOUNTS, profiles: [] }),
    history: () => Promise.resolve({ rows: [importRow()], next: null }),
    read: () => Promise.resolve(importRow()),
    upload: () => Promise.resolve({ id: "b1", pending: 13, skipped: 7, possibleDuplicates: 1 }),
    revert: () => Promise.resolve(refused(404, "not_found")),
    saveProfile: (draft, id) => Promise.resolve({ id: id ?? "p9", code: draft.code, name: draft.name, parser: draft.parser, options: draft.options, accountId: draft.account_id }),
    removeProfile: () => Promise.resolve({ ok: true }),
    ...change,
  };
}
