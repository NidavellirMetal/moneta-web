import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { BenchActions } from "../../api/workbench.ts";
import { formatDay } from "../../domain/format.ts";
import { bySnooze, holdProposal, sharePercent, type Suggestion } from "../../domain/workbench.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, type Load } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import type { Suggested } from "./look.ts";

const PREFIX = "suggestions";
const ERROR = "suggestions-write-error";
const EMPTY = "suggestions-empty";
const LATER = "suggestions-later";
const NEVER = "suggestions-never";
const PARTIAL = "suggestions-partial";

interface Acts {
  readonly accept: (item: Suggestion) => void;
  readonly snooze: (item: Suggestion) => void;
  readonly never: (item: Suggestion) => void;
}

/** Rules that the confirmed lines suggest. A suggestion counts only once a person saves its rule. */
export function SuggestionList({ load, today, actions, onNavigate }: {
  readonly load: Load<Suggested>;
  /** `YYYY-MM-DD`. */
  readonly today: string;
  readonly actions: BenchActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const writing = useAction();
  const box = useRef<HTMLDivElement>(null);
  const [refusing, setRefusing] = useState<Suggestion | null>(null);
  if (load.value === null) {
    return <Waiting prefix={PREFIX} what={t("bench.what_suggestions")} failure={load.failure} onRetry={load.reload} />;
  }
  const { open, later } = bySnooze(load.value.items, today);
  const dismiss = (item: Suggestion, snooze: boolean) => {
    writing.run(() => actions.dismiss(item.id, snooze), () => {
      setRefusing(null);
      toast({ text: t(snooze ? "bench.snoozed" : "bench.refused", { merchant: item.merchant }) });
      // The row goes, and the button with it.
      box.current?.focus();
      load.reload();
    });
  };
  const acts: Acts = {
    accept: (item) => {
      writing.run(() => actions.accept(item.id), ({ draft }) => {
        holdProposal(draft);
        onNavigate("/rules/new");
      });
    },
    snooze: (item) => { dismiss(item, true); },
    never: setRefusing,
  };
  return (
    <div ref={box} tabIndex={-1} className="stack">
      <Reloaded prefix={PREFIX} what={t("bench.what_suggestions")} load={load} />
      <Alert testId={ERROR} failure={refusing === null ? writing.failure : null} />
      <p>{t("bench.suggestions_text")}</p>
      {load.value.complete ? null : <p data-testid={PARTIAL}>{t("bench.partial", { count: load.value.items.length })}</p>}
      {open.length === 0 ? <EmptyState testId={EMPTY} text={t("bench.no_suggestions")} /> : <Items items={open} acts={acts} />}
      {later.length === 0 ? null : (
        <Card title={t("bench.later")} testId={LATER}><Items items={later} acts={acts} waiting /></Card>
      )}
      {refusing === null ? null : (
        <Dialog
          title={t("bench.never_title", { merchant: refusing.merchant })}
          description={t("bench.never_text")}
          first="cancel"
          busy={writing.busy}
          testId={NEVER}
          onClose={() => { setRefusing(null); }}
          actions={<Button variant="danger" busy={writing.busy} onClick={() => { dismiss(refusing, false); }}>{t("bench.never")}</Button>}
        >
          <Alert failure={writing.failure} />
        </Dialog>
      )}
    </div>
  );
}

function Items({ items, acts, waiting = false }: { readonly items: readonly Suggestion[]; readonly acts: Acts; readonly waiting?: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const named = (text: string, item: Suggestion) => `${text}: ${item.merchant}`;
  return (
    <ul className="act-list">
      {items.map((item) => (
        <li key={item.id}>
          <div>
            <p><strong>{item.merchant}</strong></p>
            <p className="muted">{t(item.sign === "credit" ? "bench.support_credit" : "bench.support_debit", { count: item.support, percent: sharePercent(item.shareBp) })}</p>
            {waiting ? <p className="muted">{t("bench.back_on", { day: formatDay(item.snoozeUntil, locale) })}</p> : null}
          </div>
          <div className="actions">
            <Button aria-label={named(t("bench.accept"), item)} onClick={() => { acts.accept(item); }}>{t("bench.accept")}</Button>
            {waiting ? null : <Button variant="quiet" aria-label={named(t("bench.snooze"), item)} onClick={() => { acts.snooze(item); }}>{t("bench.snooze")}</Button>}
            <Button variant="quiet" aria-label={named(t("bench.never"), item)} onClick={() => { acts.never(item); }}>{t("bench.never")}</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
