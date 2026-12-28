import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import { formatDay, formatInstant, type Locale } from "../../domain/format.ts";
import type { ImportRow, Reverted } from "../../domain/importRead.ts";
import { IMPORT_HREF, linesHref, reviewHref } from "../../domain/importWizard.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { BadgeTone, Column } from "../kit/look.ts";
import { Notice } from "../kit/Notice.tsx";
import { LoadMore, RowList } from "../kit/RowList.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { usePages } from "../usePages.ts";
import { RevertDialog } from "./RevertDialog.tsx";

const HISTORY = "import-history";
const EMPTY = "import-empty";
const EFFECTS = "import-effects";

interface HistoryProps {
  readonly actions: ImportActions;
  readonly onNavigate: (path: string) => void;
}

/** Every file that was sent, and the way to take one back. */
export function History({ actions, onNavigate }: HistoryProps) {
  const { t } = useTranslation();
  const pages = usePages(actions.history);
  const [open, setOpen] = useState<ImportRow | null>(null);
  const [reverted, setReverted] = useState<(Reverted & { readonly name: string }) | null>(null);
  if (pages.rows === null) {
    return <Waiting prefix={HISTORY} what={t("import.what_imports")} failure={pages.failure} onRetry={pages.reload} />;
  }
  return (
    <>
      <Reloaded prefix={HISTORY} what={t("import.what_imports")} load={pages} />
      <Effects reverted={reverted} />
      {pages.rows.length === 0
        ? <EmptyState testId={EMPTY} text={t("import.empty")} action={<ButtonLink variant="primary" href={IMPORT_HREF.file} onNavigate={onNavigate}>{t("nav.import")}</ButtonLink>} />
        : (
          <>
            <Imports rows={pages.rows} added={pages.added} onRevert={setOpen} onNavigate={onNavigate} />
            <LoadMore count={pages.rows.length} end={pages.end} busy={pages.moreBusy} failure={pages.moreFailure} onMore={pages.more} />
          </>
        )}
      {open === null ? null : (
        <RevertDialog
          key={open.id}
          row={open}
          actions={actions}
          onNavigate={onNavigate}
          onClose={() => { setOpen(null); }}
          onReverted={(result) => {
            setReverted({ ...result, name: open.fileName });
            setOpen(null);
            pages.reload();
          }}
        />
      )}
    </>
  );
}

/** What the last revert did, also in other imports. */
function Effects({ reverted }: { readonly reverted: (Reverted & { readonly name: string }) | null }) {
  const { t } = useTranslation();
  if (reverted === null) {
    return <Notice tone="ok" testId={EFFECTS}>{null}</Notice>;
  }
  const parts = [
    t("import.reverted", { name: reverted.name }),
    reverted.unlinked > 0 ? t("import.unlinked", { count: reverted.unlinked }) : "",
    reverted.reopened > 0 ? t("import.reopened", { count: reverted.reopened }) : "",
  ];
  return <Notice tone="ok" testId={EFFECTS}>{parts.filter((part) => part !== "").join(" ")}</Notice>;
}

interface ImportsProps {
  readonly rows: readonly ImportRow[];
  readonly added: number | null;
  readonly onRevert: (row: ImportRow) => void;
  readonly onNavigate: (path: string) => void;
}

function Imports({ rows, added, onRevert, onNavigate }: ImportsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const wide = useMedia(WIDE);
  const actions = (row: ImportRow) => <RowActions row={row} onRevert={onRevert} onNavigate={onNavigate} />;
  if (!wide) {
    return (
      <RowList
        testId={HISTORY}
        label={t("import.history")}
        rows={rows}
        rowId={(row) => row.id}
        focusRow={added}
        face={(row) => ({
          title: row.fileName,
          end: <Status row={row} />,
          detail: (
            <>
              <span className="import-facts">{[placeOf(row, locale), formatInstant(row.createdAt, locale), t("import.lines", { count: row.lines })].join(" · ")}</span>
              {actions(row)}
            </>
          ),
        })}
      />
    );
  }
  const columns: readonly Column<ImportRow>[] = [
    { id: "date", header: t("import.sent_on"), cell: (row) => formatInstant(row.createdAt, locale) },
    { id: "file", header: t("import.file"), main: true, wide: true, cell: (row) => <span className="cell-two"><span>{row.fileName}</span><span>{placeOf(row, locale)}</span></span> },
    { id: "lines", header: t("import.lines_header"), align: "end", cell: (row) => row.lines },
    { id: "status", header: t("import.status"), cell: (row) => <Status row={row} /> },
    { id: "actions", header: t("import.actions"), cell: actions },
  ];
  return <DataTable testId={HISTORY} caption={t("import.history")} columns={columns} rows={rows} rowId={(row) => row.id} focusRow={added} />;
}

/** The account and the days of an import. */
function placeOf(row: ImportRow, locale: Locale): string {
  return [row.accountName, periodOf(row, locale)].filter((part) => part !== "").join(" · ");
}

function periodOf({ from, to }: ImportRow, locale: Locale): string {
  return [from, to].filter((day, index, days) => day !== "" && days.indexOf(day) === index).map((day) => formatDay(day, locale)).join(" – ");
}

const TONES: Readonly<Record<string, BadgeTone>> = { open: "info", done: "ok", failed: "danger" };

function Status({ row: { status, pending } }: { readonly row: ImportRow }) {
  const { t } = useTranslation();
  const texts: Readonly<Record<string, () => string>> = {
    open: () => pending > 0 ? t("import.status_waiting", { number: pending }) : t("import.status_open"),
    done: () => t("import.status_done"),
    reverted: () => t("import.status_reverted"),
    failed: () => t("import.status_failed"),
  };
  return <Badge tone={TONES[status]}>{texts[status]?.() ?? status}</Badge>;
}

/** The names of the file keep the buttons of the rows apart. */
function RowActions({ row, onRevert, onNavigate }: { readonly row: ImportRow } & Pick<ImportsProps, "onRevert" | "onNavigate">) {
  const { t } = useTranslation();
  const name = <span className="sr-only"> {row.fileName}</span>;
  return (
    <div className="import-actions">
      {row.pending > 0 ? <ButtonLink testId={`import-continue-${row.id}`} href={reviewHref(row.id)} onNavigate={onNavigate}>{t("import.continue")}{name}</ButtonLink> : null}
      {row.confirmed > 0 ? <ButtonLink testId={`import-lines-${row.id}`} variant="quiet" href={linesHref(row)} onNavigate={onNavigate}>{t("import.see_lines")}{name}</ButtonLink> : null}
      {row.status === "reverted" ? null : <Button testId={`import-revert-${row.id}`} variant="quiet" onClick={() => { onRevert(row); }}>{t("import.revert")}{name}</Button>}
    </div>
  );
}
