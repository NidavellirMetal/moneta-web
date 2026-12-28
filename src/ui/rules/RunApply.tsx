import { useState } from "react";
import { useTranslation } from "react-i18next";

import { refused, type Failure } from "../../api/outcome.ts";
import type { ApplyOutcome, RunPage } from "../../api/reclassify.ts";
import { attestChosen, hasManual, type AttestResult } from "../../domain/reclassify.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field } from "../kit/Field.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { choiceName } from "../txn/labels.ts";
import { PreviewDialog } from "./PreviewDialog.tsx";
import type { Accepted, PageProps } from "./RunScreen.tsx";
import { canApply, canUndo } from "./runStatus.ts";

const TYPED = "run-typed";
const APPLY = "run-apply";
const UNDO = "run-undo";
const AGAIN = "run-again";
const STALE = "run-stale";
const ERROR = "run-write-error";
const ATTEST = "run-attest";
const NOTHING_TO_DO = "run-nothing";
const NOTHING: AttestResult = { kind: "none" };

type Summary = AttestResult & { readonly kind: "ready" };

interface ApplyProps extends PageProps {
  readonly accepted: Accepted;
  /** Say what the engine did. */
  readonly onDone: (text: string) => void;
}

/** What a person can do with the preview: apply it, take it back, or ask for a new one. */
export function RunApply(props: ApplyProps) {
  const { run } = props.page;
  const { t } = useTranslation();
  const [outdated, setOutdated] = useState(false);
  const stale = run.status === "stale" || outdated;
  const onFailed = (failure: Failure) => {
    if (failure.code === "preview_stale") {
      setOutdated(true);
    }
  };
  return (
    <>
      <Stale {...props} stale={stale} />
      <Notice tone="warn">{run.status === "failed" ? t("run.failed_text") : null}</Notice>
      {canApply(run.status) && !stale ? <Offer {...props} onFailed={onFailed} /> : null}
      {canUndo(run.status) ? <Undo {...props} /> : null}
    </>
  );
}

type OfferProps = ApplyProps & { readonly onFailed: (failure: Failure) => void };

/** A preview without a change has nothing to accept. */
function Offer(props: OfferProps) {
  const { t } = useTranslation();
  return props.page.run.wouldChange === 0 ? <p data-testid={NOTHING_TO_DO}>{t("run.nothing")}</p> : <Accept {...props} />;
}

/** Apply what the person accepted. A change of scope asks for the totals first. */
function Accept({ page, window, actions, accepted, onDone, onReload, onFailed }: OfferProps) {
  const { t } = useTranslation();
  const { run, rows, catalog } = page;
  const writing = useAction(run.id);
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState<AttestResult>(NOTHING);
  const manual = window.includeManual || hasManual(rows);
  const send = (summary: AttestResult) => {
    writing.run(
      () => actions.apply(run.id, run.hash, {
        accept_label_changes: accepted.labels,
        accepted_scope_change_ids: [...accepted.ticks],
        attestation: summary.kind === "ready" ? bodyOf(summary.body) : null,
      }),
      (result: ApplyOutcome) => {
        setAsking(NOTHING);
        onDone(t("run.written", { count: result.written }));
        onReload();
      },
      (failure) => {
        setAsking(NOTHING);
        onFailed(failure);
      },
    );
  };
  const submit = () => {
    const summary = attestChosen(rows, catalog.scopes, accepted.labels, accepted.ticks);
    if (summary.kind === "missing") {
      writing.fail(refused(422, "rule_reference_invalid"));
    } else if (summary.kind === "ready") {
      setAsking(summary);
    } else {
      send(summary);
    }
  };
  const reason = blockedBy(page.complete, accepted, !manual || typed.trim() === String(run.wouldChange));
  return (
    <>
      {manual ? (
        <Field label={t("run.typed", { count: run.wouldChange })} help={t("run.typed_help")}>
          {(control) => <input {...control} inputMode="numeric" autoComplete="off" data-testid={TYPED} value={typed} onChange={(event) => { setTyped(event.target.value); }} />}
        </Field>
      ) : null}
      <Alert testId={ERROR} failure={writing.failure} />
      <div className="actions">
        <Button testId={APPLY} variant="primary" busy={writing.busy} blocked={reason === null ? null : t(reason)} onClick={submit}>{t("run.apply")}</Button>
      </div>
      {asking.kind === "ready" ? <Attest summary={asking} page={page} busy={writing.busy} onClose={() => { setAsking(NOTHING); }} onConfirm={() => { send(asking); }} /> : null}
    </>
  );
}

/** Why the preview cannot be applied as it is, or null. */
function blockedBy(complete: boolean, { labels, ticks }: Accepted, counted: boolean) {
  if (!complete) {
    return "run.too_many";
  }
  if (!labels && ticks.length === 0) {
    return "run.pick_first";
  }
  return counted ? null : "run.type_first";
}

function Undo({ page, actions, onDone, onReload }: ApplyProps) {
  const { t } = useTranslation();
  const { id } = page.run;
  const writing = useAction(id);
  const [open, setOpen] = useState(false);
  const undo = () => {
    writing.run(() => actions.revert(id), (result) => {
      setOpen(false);
      onDone(t("run.reverted_count", { restored: result.reverted, skipped: result.skipped }));
      onReload();
    });
  };
  return (
    <>
      <div className="actions"><Button testId={UNDO} onClick={() => { setOpen(true); }}>{t("run.revert")}</Button></div>
      {open ? (
        <Dialog
          title={t("run.undo_title")}
          description={t("run.undo_text")}
          first="cancel"
          busy={writing.busy}
          onClose={() => { setOpen(false); }}
          actions={<Button variant="primary" busy={writing.busy} onClick={undo}>{t("run.revert")}</Button>}
        >
          <Alert testId={ERROR} failure={writing.failure} />
        </Dialog>
      ) : null}
    </>
  );
}

/** A list that is no longer valid, and the way to a new one. */
function Stale({ page, window, actions, stale, onNavigate }: ApplyProps & { readonly stale: boolean }) {
  const { t } = useTranslation();
  const { run, ruleName, catalog } = page;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Notice tone="warn" testId={STALE} action={<Button testId={AGAIN} onClick={() => { setOpen(true); }}>{t("run.again")}</Button>}>{stale ? t("run.stale") : null}</Notice>
      {open ? (
        <PreviewDialog
          rule={run.ruleId === null ? undefined : { id: run.ruleId, name: ruleName ?? t("run.unknown_rule") }}
          start={window}
          accounts={catalog.accounts}
          runs={actions}
          onClose={() => { setOpen(false); }}
          onNavigate={(path) => { setOpen(false); onNavigate(path); }}
        />
      ) : null}
    </>
  );
}

/** Money that moves to another scope changes who paid what, so the person confirms the totals. */
function Attest({ summary, page, busy, onClose, onConfirm }: {
  readonly summary: Summary;
  readonly page: RunPage;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <Dialog
      title={t("txn.scope_title")}
      description={t("run.confirm_scope")}
      testId={ATTEST}
      busy={busy}
      onClose={onClose}
      actions={<Button variant="primary" busy={busy} onClick={onConfirm}>{t("run.confirm")}</Button>}
    >
      <ul className="lines">
        {summary.body.by_scope.map((row) => (
          <li key={row.scope_id}>
            <span className="lines-main">{t("run.scope_total", { scope: choiceName(page.catalog.scopes, row.scope_id, locale), count: row.count })}</span>
            <MoneyCell minor={row.total_minor} />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function bodyOf(body: Summary["body"]) {
  return { ...body, by_scope: body.by_scope.map((row) => ({ ...row })) };
}
