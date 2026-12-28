import type { Client } from "openapi-fetch";

import { dataOf, firstFailure, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import {
  readAccounts,
  readImport,
  readImports,
  readProfiles,
  readUploaded,
  revertCounts,
  type ImportCatalog,
  type ImportRow,
  type Reverted,
  type Uploaded,
} from "../domain/importRead.ts";
import { readCursor } from "../domain/reclassify.ts";
import type { paths } from "../generated/schema.ts";
import type { Page } from "../ui/usePages.ts";

/** What the import page asks the engine to do. None of these registers a line. */
export interface ImportActions {
  readonly catalog: () => Promise<ImportCatalog | Failure>;
  /** Imports, newest first. */
  readonly history: (cursor: string | null) => Promise<Page<ImportRow> | Failure>;
  readonly read: (id: string) => Promise<ImportRow | Failure>;
  /** `profileId` names the saved columns of a CSV. */
  readonly upload: (accountId: string, file: File, profileId: string | null) => Promise<Uploaded | Failure>;
  /** `force` also removes lines that were changed after they were registered. */
  readonly revert: (id: string, force: boolean) => Promise<Reverted | Failure>;
}

export function importActions(api: Client<paths>): ImportActions {
  return {
    catalog: () => loadCatalog(api),
    history: (cursor) => loadHistory(api, cursor),
    read: async (id) => parsed(await outcome(api.GET("/api/v1/imports/{batch_id}", { params: { path: { batch_id: id } } })), readImport),
    upload: (accountId, file, profileId) => uploadFile(api, accountId, file, profileId),
    revert: (id, force) => revertImport(api, id, force),
  };
}

const ALL = { params: { query: { limit: 200 } } } as const;

async function loadCatalog(api: Client<paths>): Promise<ImportCatalog | Failure> {
  const accounts = await outcome(api.GET("/api/v1/accounts", ALL));
  const profiles = await outcome(api.GET("/api/v1/import-profiles", ALL));
  return firstFailure(accounts, profiles) ?? { accounts: readAccounts(dataOf(accounts)), profiles: readProfiles(dataOf(profiles)) };
}

async function loadHistory(api: Client<paths>, cursor: string | null): Promise<Page<ImportRow> | Failure> {
  const query = { limit: 50, ...(cursor === null ? {} : { cursor }) };
  return parsed(await outcome(api.GET("/api/v1/imports", { params: { query } })), (data) => ({ rows: readImports(data), next: readCursor(data) }));
}

/** Stage one file. The name, the bytes, and the choices go to the engine and nowhere else. */
async function uploadFile(api: Client<paths>, accountId: string, file: File, profileId: string | null): Promise<Uploaded | Failure> {
  const sent = await outcome(api.POST("/api/v1/imports", {
    body: { account_id: accountId, file, ...(profileId === null ? {} : { profile_id: profileId }) },
    bodySerializer: formOf,
  }));
  return parsed(sent, readUploaded);
}

function formOf(body: Readonly<Record<string, string | File>> = {}): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(body)) {
    form.set(name, value);
  }
  return form;
}

async function revertImport(api: Client<paths>, id: string, force: boolean): Promise<Reverted | Failure> {
  const sent = await outcome(api.POST("/api/v1/imports/{batch_id}:revert", { params: { path: { batch_id: id }, query: { force } } }));
  return isFailure(sent) ? sent : revertCounts(sent.data);
}
