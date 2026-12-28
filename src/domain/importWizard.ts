import { CSV_PARSER } from "./csvOptions.ts";
import { EVERY_LINE, listHref } from "./filters.ts";
import type { ImportRow, Profile } from "./importRead.ts";

/** One accepted upload kind. */
type FileKind = "pdf" | "csv" | "xls" | "xlsx";

/** What the file picker offers. The engine looks at the bytes. */
export const ACCEPTED = ".pdf,.csv,.xls,.xlsx";

/** The largest file the engine takes. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** The parts of the page. */
export const IMPORT_TABS = ["file", "history", "profiles"] as const;

export type ImportTab = (typeof IMPORT_TABS)[number];

export const IMPORT_HREF: Readonly<Record<ImportTab, string>> = { file: "/import", history: "/import/history", profiles: "/import/profiles" };

/** The part of the page that an address opens. */
export function importTab(path: string): ImportTab {
  const bare = path.split("?")[0];
  return IMPORT_TABS.find((tab) => IMPORT_HREF[tab] === bare) ?? "file";
}

/** The extension, or null when the engine cannot read that file. */
export function fileKind(name: string): FileKind | null {
  const ext = name.split(".").at(-1)?.toLowerCase() ?? "";
  return ext === "pdf" || ext === "csv" || ext === "xls" || ext === "xlsx" ? ext : null;
}

/** Why the page does not take the files, or null when there is one that it can send. */
export type FileProblem = "one" | "kind" | "too_large";

export function rejectFiles(files: readonly { readonly name: string; readonly size: number }[]): FileProblem | null {
  const [file, more] = files;
  if (file === undefined || more !== undefined) {
    return "one";
  }
  if (fileKind(file.name) === null) {
    return "kind";
  }
  return file.size > MAX_UPLOAD_BYTES ? "too_large" : null;
}

/** The size as a person reads it. A small file has at least 1 KB. */
export function fileSize(bytes: number, locale: string): string {
  const kilobytes = Math.max(1, Math.ceil(bytes / 1024));
  return kilobytes < 1024
    ? `${String(kilobytes)} KB`
    : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(kilobytes / 1024)} MB`;
}

/** The profiles that can read a file of this account. */
export function profilesFor(profiles: readonly Profile[], accountId: string): readonly Profile[] {
  return profiles.filter((profile) => profile.parser === CSV_PARSER && (profile.accountId === null || profile.accountId === accountId));
}

/** The profile to choose first: the only one that belongs to the account. */
export function presetProfile(profiles: readonly Profile[], accountId: string): string {
  const [own, more] = profiles.filter((profile) => profile.accountId === accountId && profile.options !== null);
  return own === undefined || more !== undefined ? "" : own.id;
}

/** The profiles with one of them saved: replaced, or added at the end. */
export function withProfile(profiles: readonly Profile[], saved: Profile): readonly Profile[] {
  return profiles.some((profile) => profile.id === saved.id)
    ? profiles.map((profile) => profile.id === saved.id ? saved : profile)
    : [...profiles, saved];
}

/** Review opens the inbox for this import. Nothing is registered here. */
export function reviewHref(batchId: string): string {
  return `/review?batch=${encodeURIComponent(batchId)}`;
}

/** The registered lines of the account in the days of an import. The engine has no filter for one import. */
export function linesHref(row: Pick<ImportRow, "accountId" | "from" | "to">): string {
  return listHref({ ...EVERY_LINE, account: row.accountId, from: row.from, to: row.to });
}

/** Where the lines of an import are now. */
export function importHref(row: Pick<ImportRow, "id" | "pending">): string {
  return row.pending > 0 ? reviewHref(row.id) : IMPORT_HREF.history;
}
