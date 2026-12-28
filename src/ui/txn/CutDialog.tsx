import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import { isFailure, type Failure } from "../../api/outcome.ts";
import { cutBody, MOST_CUTS, type CutBody } from "../../domain/cut.ts";
import { formatMinor } from "../../domain/format.ts";
import type { TemplateShare } from "../../domain/templates.ts";
import { labelText, type TxnCatalog, type TxnDetail, type TxnRow } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field } from "../kit/Field.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const DIALOG = "txn-cut";
const PICK = "txn-cut-template";
const SAVE = "txn-cut-save";

/** What the template makes of each amount. An amount that it cannot cut has no parts. */
type Tried = ReadonlyMap<number, readonly TemplateShare[] | null>;

/** A line that can be cut, and what cuts it. */
interface Ready {
  readonly row: TxnRow;
  readonly body: CutBody;
}

interface CutRun {
  readonly cut: readonly TxnDetail[];
  readonly failed: readonly TxnRow[];
  /** Why the last one failed. */
  readonly reason: Failure | null;
}

/** Nothing else can work after these, so the rest waits. */
function stops(failure: Failure): boolean {
  return failure.kind === "offline" || failure.status === 401;
}

async function tryAmounts(actions: LedgerActions, id: string, rows: readonly TxnRow[]): Promise<{ readonly tried: Tried } | Failure> {
  const tried = new Map<number, readonly TemplateShare[] | null>();
  for (const amount of new Set(rows.map((row) => row.amountMinor))) {
    const answer = await actions.templates.preview(amount, { id });
    if (isFailure(answer) && answer.status !== 422) {
      return answer;
    }
    tried.set(amount, isFailure(answer) ? null : answer.shares);
  }
  return { tried };
}

/** Cut many lines as one template says: the result of each one first, then one request after the other. */
export function CutDialog({ rows, catalog, actions, onClose, onSaved }: {
  readonly rows: readonly TxnRow[];
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onClose: () => void;
  readonly onSaved: (rows: readonly TxnRow[]) => void;
}) {
  const { t } = useTranslation();
  const [cut, setCut] = useState<ReadonlySet<string>>(new Set());
  const whole = rows.filter((row) => row.allocations.length === 1 && !cut.has(row.id));
  const split = rows.filter((row) => row.allocations.length > 1).length;
  const trial = useTrial(actions, whole);
  const ready = whole.flatMap((row): Ready[] => {
    const shares = trial.tried?.get(row.amountMinor) ?? null;
    const body = shares === null ? null : cutBody(row, shares, catalog);
    return body === null ? [] : [{ row, body }];
  });
  const cuts = useCuts(actions, (run) => {
    setCut(new Set([...cut, ...run.cut.map((row) => row.id)]));
    if (run.cut.length > 0) {
      onSaved(run.cut);
    }
    if (run.failed.length === 0) {
      onClose();
    }
  });
  const tooMany = whole.length > MOST_CUTS;
  return (
    <Dialog
      title={t("txn.template_apply")}
      description={t("txn.cut_text")}
      testId={DIALOG}
      busy={cuts.busy}
      onClose={onClose}
      actions={(
        <Button variant="primary" testId={SAVE} busy={cuts.busy} blocked={ready.length > 0 && !tooMany ? null : t("txn.cut_first")} onClick={() => { cuts.start(ready); }}>
          {t("txn.cut_save", { count: ready.length })}
        </Button>
      )}
    >
      {tooMany ? <p>{t("txn.cut_most", { most: MOST_CUTS })}</p> : <TemplatePick actions={actions} value={trial.id} busy={cuts.busy || trial.busy} onChange={trial.pick} />}
      {split === 0 ? null : <p>{t("txn.left_split", { count: split })}</p>}
      <Alert failure={trial.failure} />
      {trial.tried === null ? null : <Results rows={whole} tried={trial.tried} failed={cuts.failed} catalog={catalog} />}
      <p role="status">{cuts.busy ? t("txn.cut_progress", { done: cuts.done, total: ready.length }) : ""}</p>
      <Failed count={cuts.failed.size} reason={cuts.reason} />
    </Dialog>
  );
}

/** The chosen template, and what it makes of the lines. */
function useTrial(actions: LedgerActions, rows: readonly TxnRow[]) {
  const [id, setId] = useState("");
  const [tried, setTried] = useState<Tried | null>(null);
  const trying = useAction(id);
  const pick = (next: string) => {
    setId(next);
    setTried(null);
  };
  const { run } = trying;
  const latest = useRef(rows);
  useEffect(() => {
    if (id !== "") {
      run(() => tryAmounts(actions, id, latest.current), (answer) => { setTried(answer.tried); });
    }
  }, [actions, id, run]);
  return { id, tried, pick, busy: trying.busy, failure: trying.failure };
}

/** One request for each line, in order. It stops when the page closes. */
function useCuts(actions: LedgerActions, onEnd: (run: CutRun) => void) {
  const { t } = useTranslation();
  const toast = useToast();
  const cutting = useAction();
  const [done, setDone] = useState(0);
  const [last, setLast] = useState<CutRun | null>(null);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  const work = async (ready: readonly Ready[]): Promise<CutRun> => {
    const cut: TxnDetail[] = [];
    const failed: TxnRow[] = [];
    let reason: Failure | null = null;
    for (const [index, { row, body }] of ready.entries()) {
      const answer = await actions.save(row.id, body);
      if (isFailure(answer)) {
        failed.push(row);
        reason = answer;
      } else {
        cut.push(answer);
      }
      if (!open.current || (isFailure(answer) && stops(answer))) {
        return { cut, failed: [...failed, ...ready.slice(index + 1).map((next) => next.row)], reason };
      }
      setDone(index + 1);
    }
    return { cut, failed, reason };
  };
  const start = (ready: readonly Ready[]) => {
    setDone(0);
    setLast(null);
    cutting.run(() => work(ready), (run) => {
      setLast(run);
      if (run.cut.length > 0) {
        toast({ text: t("txn.changed", { count: run.cut.length }) });
      }
      onEnd(run);
    });
  };
  return { busy: cutting.busy, done, start, failed: new Set(last?.failed.map((row) => row.id)), reason: last?.reason ?? null };
}

function TemplatePick({ actions, value, busy, onChange }: {
  readonly actions: LedgerActions;
  readonly value: string;
  readonly busy: boolean;
  readonly onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const templates = useLoad(actions.templates.list);
  const rows = templates.value?.rows ?? [];
  return (
    <>
      <Field label={t("txn.template")}>
        {(control) => (
          <select {...control} data-testid={PICK} value={value} aria-disabled={busy} onChange={(event) => { if (!busy) { onChange(event.target.value); } }}>
            <option value="">{t("txn.choose")}</option>
            {rows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        )}
      </Field>
      {templates.value !== null && rows.length === 0 ? <p>{t("txn.templates_none")}</p> : null}
      <Alert failure={templates.failure} onRetry={templates.reload} />
    </>
  );
}

/** Each line with the parts it gets. */
function Results({ rows, tried, failed, catalog }: {
  readonly rows: readonly TxnRow[];
  readonly tried: Tried;
  readonly failed: ReadonlySet<string>;
  readonly catalog: TxnCatalog;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const nameOf = (code: string) => labelText(catalog.scopes.find((scope) => scope.code === code)?.label ?? { pt: code, en: code }, locale);
  const textOf = (row: TxnRow) => {
    const shares = tried.get(row.amountMinor) ?? null;
    if (shares === null) {
      return t("txn.cut_unfit");
    }
    return cutBody(row, shares, catalog) === null
      ? t("txn.cut_tag")
      : shares.map((share) => `${nameOf(share.scopeCode)} ${formatMinor(share.amountMinor, locale, { signed: true })}`).join(" · ");
  };
  return (
    <ul className="lines" aria-label={t("txn.template_result")}>
      {rows.map((row) => (
        <li key={row.id}>
          <span className="lines-main">
            <span>{row.description}</span>
            <span className="muted">{textOf(row)}</span>
          </span>
          {failed.has(row.id) ? <span className="badge badge-danger">{t("txn.cut_not_done")}</span> : null}
          <MoneyCell minor={row.amountMinor} />
        </li>
      ))}
    </ul>
  );
}

function Failed({ count, reason }: { readonly count: number; readonly reason: Failure | null }) {
  const { t } = useTranslation();
  return (
    <>
      <Alert failure={reason} />
      {count === 0 ? null : <p>{t("txn.cut_failed", { count })}</p>}
    </>
  );
}
