import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { refused } from "../../api/outcome.ts";
import type { RunActions } from "../../api/reclassify.ts";
import { isoDate } from "../../domain/extra.ts";
import { listHref, readFilter } from "../../domain/filters.ts";
import { txnId } from "../../domain/txnPath.ts";
import type { TxnCatalog } from "../../domain/txnRead.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Line } from "./Drawer.tsx";
import { LineFilters } from "./Filters.tsx";
import { LineList } from "./List.tsx";
import { Reapply } from "./Reapply.tsx";
import { useLines } from "./useLines.ts";

const TXN = "txn";
const EXPORT = "txn-export";

const NO_RUNS = () => Promise.resolve(refused(404, "not_found"));

const IDLE_RUNS: RunActions = { preview: NO_RUNS, load: NO_RUNS, apply: NO_RUNS, revert: NO_RUNS };

interface TxnProps {
  readonly path: string;
  readonly actions: LedgerActions;
  readonly runs?: RunActions;
  /** The id of the signed-in person. */
  readonly me: string;
  readonly now?: Date;
  readonly onNavigate: (path: string) => void;
}

/** Registered lines, and the line that is open. */
export function TxnScreen(props: TxnProps) {
  const { t } = useTranslation();
  const names = useLoad(props.actions.catalog);
  if (names.value === null) {
    return <Waiting prefix={TXN} what={t("txn.what")} failure={names.failure} onRetry={names.reload} />;
  }
  return (
    <>
      <Reloaded prefix={TXN} load={names} />
      <Ledger {...props} catalog={names.value} />
    </>
  );
}

function Ledger({ path, actions, runs = IDLE_RUNS, me, now = new Date(), catalog, onNavigate }: TxnProps & { readonly catalog: TxnCatalog }) {
  const { t } = useTranslation();
  const query = path.split("?")[1] ?? "";
  const filter = useMemo(() => readFilter(`?${query}`), [query]);
  const lines = useLines(actions, filter, me);
  const id = txnId(path);
  if (id !== null) {
    return <Line id={id} catalog={catalog} actions={actions} runs={runs} onBack={() => { onNavigate(listHref(filter)); }} onNavigate={onNavigate} />;
  }
  return (
    <>
      <div className="txn-tools">
        <Reapply catalog={catalog} runs={runs} onNavigate={onNavigate} />
        <ButtonLink testId={EXPORT} href={exportPage(filter.from, filter.to)} onNavigate={onNavigate}>{t("txn.export")}</ButtonLink>
      </div>
      <LineFilters filter={filter} catalog={catalog} actions={actions} today={isoDate(now)} onChange={(next) => { onNavigate(listHref(next)); }} />
      <LineList lines={lines} catalog={catalog} filter={filter} onNavigate={onNavigate} />
    </>
  );
}

/** The export takes whole days and no other filter, so only the period goes along. */
function exportPage(from: string, to: string): string {
  return from === "" || to === "" ? "/settings/inputs" : `/settings/inputs?${new URLSearchParams({ from, to }).toString()}`;
}
