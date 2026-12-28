import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import { formatDay } from "../../domain/format.ts";
import type { ImportRow, Uploaded } from "../../domain/importRead.ts";
import { IMPORT_HREF, reviewHref } from "../../domain/importWizard.ts";
import { Badge, Confidence } from "../kit/Badge.tsx";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useLoad, type Load } from "../remote.ts";
import { Reloaded } from "../Remote.tsx";

const RECEIVED = "import-received";
const COUNTS = "import-counts";
const BALANCE = "import-balance";
const REFRESH = "import-refresh";
const REVIEW = "import-review";
const LATER = "import-later";
const AGAIN = "import-again";

/** How often the engine is asked for the proposals, and how many times before the person has to ask. */
const EVERY_MS = 2000;
const TURNS = 30;
const NAMED_ROWS = 10;
const BANDS = ["high", "medium", "low"] as const;

/** What the engine found in the file. Nothing is registered yet. */
export function Received({ uploaded, actions, onAgain, onNavigate }: {
  readonly uploaded: Uploaded & { readonly fileName: string };
  readonly actions: ImportActions;
  readonly onAgain: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const place = useRef<HTMLDivElement>(null);
  const { id } = uploaded;
  const load = useLoad(useCallback(() => actions.read(id), [actions, id]));
  const row = load.value;
  const pending = row?.pending ?? uploaded.pending;
  useEffect(() => {
    place.current?.focus();
  }, []);
  usePolling(load);
  return (
    <div ref={place} tabIndex={-1} className="import-received" data-testid={RECEIVED}>
      <Card title={t("import.step_received", { name: uploaded.fileName })}>
        <Reloaded prefix={RECEIVED} what={t("import.what_import")} load={load} />
        <Counts uploaded={uploaded} row={row} />
        <p>{t(pending > 0 ? "import.not_registered" : "import.nothing_new")}</p>
        {row === null ? null : <Checks row={row} />}
        <Refreshing load={load} />
        <div className="import-next">
          <Button variant="quiet" testId={AGAIN} onClick={onAgain}>{t("import.again")}</Button>
          <ButtonLink testId={LATER} href={IMPORT_HREF.history} onNavigate={onNavigate}>{t(pending > 0 ? "import.later" : "import.open_history")}</ButtonLink>
          {pending > 0 ? <ButtonLink variant="primary" testId={REVIEW} href={reviewHref(id)} onNavigate={onNavigate}>{t("import.review", { count: pending })}</ButtonLink> : null}
        </div>
      </Card>
    </div>
  );
}

/** The proposals of a new import come a moment later. */
function usePolling({ value, revision, reload }: Load<ImportRow>): void {
  const waiting = value?.refreshing === true && revision < TURNS;
  useEffect(() => {
    if (!waiting) {
      return undefined;
    }
    const timer = setTimeout(reload, EVERY_MS);
    return () => { clearTimeout(timer); };
  }, [waiting, revision, reload]);
}

function Refreshing({ load }: { readonly load: Load<ImportRow> }) {
  const { t } = useTranslation();
  const late = load.revision >= TURNS;
  return (
    <Notice tone="info" testId={REFRESH} action={late ? <Button onClick={load.reload}>{t("import.ask_again")}</Button> : null}>
      {load.value?.refreshing === true ? t(late ? "import.calculating_late" : "import.calculating") : null}
    </Notice>
  );
}

/** The days and the counts. A count of zero says nothing. */
function Counts({ uploaded, row }: { readonly uploaded: Uploaded; readonly row: ImportRow | null }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { skipped, possibleDuplicates } = row ?? uploaded;
  const parts = [
    row === null || row.from === "" ? "" : t("import.period", { from: formatDay(row.from, locale), to: formatDay(row.to, locale) }),
    row === null ? "" : t("import.lines", { count: row.lines }),
    skipped === 0 ? "" : t("import.skipped", { count: skipped }),
    possibleDuplicates === 0 ? "" : t("import.duplicates", { count: possibleDuplicates }),
  ];
  return <p data-testid={COUNTS}>{parts.filter((part) => part !== "").join(" · ")}</p>;
}

/** Whether the balances of the file follow from its lines, and how sure the proposals are. */
function Checks({ row }: { readonly row: ImportRow }) {
  return (
    <>
      <Balance balance={row.balance} />
      {row.pending === 0 ? null : (
        <ul className="import-bands">
          {BANDS.filter((band) => row.bands[band] > 0).map((band) => <li key={band}><Confidence band={band} /> {row.bands[band]}</li>)}
        </ul>
      )}
    </>
  );
}

function Balance({ balance }: Pick<ImportRow, "balance">) {
  const { t } = useTranslation();
  if (balance === null) {
    return null;
  }
  if (balance.count === 0) {
    return <p data-testid={BALANCE}><Badge tone="ok">{t("import.balance_ok")}</Badge></p>;
  }
  const rows = `${balance.rows.slice(0, NAMED_ROWS).join(", ")}${balance.count > NAMED_ROWS ? "…" : ""}`;
  return <p data-testid={BALANCE}><Badge tone="warn">{t("import.balance_off")}</Badge> {t("import.balance_rows", { count: balance.count, rows })}</p>;
}
