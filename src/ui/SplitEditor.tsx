import { useEffect, useReducer, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../api/ledger.ts";
import type { Failure } from "../api/outcome.ts";
import { preventThen } from "../app/actions.ts";
import { formatMinor, parseMinor, type Locale } from "../domain/format.ts";
import { MOST_PARTS, parsePercent, reduceSplit, remainder, scopeSummary, type SplitEvent, type SplitRow, type SplitState } from "../domain/split.ts";
import { allocationSave, LONGEST_NOTE, type AllocationSave, type PartLabels } from "../domain/txnDraft.ts";
import type { TxnCatalog } from "../domain/txnRead.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { Field, MoneyField } from "./kit/Field.tsx";
import { MoneyCell } from "./kit/MoneyCell.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { PartFields, type LabelChange, type PartLabel } from "./PartFields.tsx";
import { useAction, type Action } from "./remote.ts";
import { Alert } from "./Remote.tsx";
import { ApplyTemplate, KeepTemplate } from "./TemplateTools.tsx";
import { ScopeDialog } from "./txn/ScopeDialog.tsx";
import { useSubcategories, type Subcategories } from "./txn/useSubcategories.ts";

const FORM = "split-editor";
const LEFT = "split-left";
const EQUAL = "split-equal";
const PERCENT = "split-percent";
const ADD = "split-add";
const SAVE = "split-save";
const CANCEL = "split-cancel";
const ERROR = "split-error";
const KEEP = "split-keep";
const LEAVING = "split-leaving";

type Asking = "scope" | "leave" | "keep";

type Ready = AllocationSave & { readonly ok: true };

/** Typed texts of amounts and percents, by row. A row without one shows its number. */
type Typed = ReadonlyMap<string, string>;

/** Cut a line into parts. Nothing is stored before "Save". */
export function SplitEditor<Saved>({ start, fees, catalog, actions, onSave, onSaved, onCancel }: {
  readonly start: SplitState;
  /** How many exchange fees are linked to the line. */
  readonly fees: number;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onSave: (body: Ready) => Promise<Saved | Failure>;
  readonly onSaved: (saved: Saved) => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [before] = useState(start);
  const [state, change] = useReducer(reduceSplit, start);
  const [typed, setTyped] = useState<Typed>(new Map());
  const [asking, setAsking] = useState<Asking | null>(null);
  const saving = useAction();
  const subcategories = useSubcategories(actions, state.rows.map((row) => row.categoryId));
  const labels: PartLabels = { ...catalog, subcategories: subcategories.rows, known: subcategories.known };
  const save = allocationSave(state, before.rows, labels);
  const box = useRef<HTMLFormElement>(null);
  useRowFocus(box, state);
  const send = (body: Ready) => { saving.run(() => onSave(body), onSaved); };
  const submit = () => {
    if (save.ok && save.attestation !== null) {
      setAsking("scope");
    } else if (save.ok) {
      send(save);
    }
  };
  const reason = useReason(state, save, typed);
  const all = (event: SplitEvent) => {
    setTyped(new Map());
    change(event);
  };
  return (
    <>
      <form ref={box} className="split-editor" data-testid={FORM} onSubmit={preventThen(submit)}>
        <div className="actions">
          <Button testId={EQUAL} onClick={() => { all({ type: "equal" }); }}>{t("txn.equal")}</Button>
          <Button testId={PERCENT} aria-pressed={state.mode === "percent"} onClick={() => { all({ type: "mode", mode: state.mode === "percent" ? "amount" : "percent" }); }}>{t("txn.percent")}</Button>
          <ApplyTemplate total={state.total} catalog={catalog} actions={actions} onRows={(rows) => { all({ type: "parts", rows }); }} />
        </div>
        <Alert failure={subcategories.failure} onRetry={subcategories.retry} />
        {state.rows.map((row, index) => (
          <Part key={row.key} row={row} index={index} state={state} catalog={catalog} subcategories={subcategories} typed={typed} onTyped={setTyped} onChange={change} />
        ))}
        <div className="actions">
          <Button testId={ADD} blocked={state.rows.length < MOST_PARTS ? null : t("txn.parts_most", { most: MOST_PARTS })} onClick={() => { change({ type: "add" }); }}>{t("txn.add_part")}</Button>
        </div>
        <Left state={state} locale={locale} />
        {fees === 0 ? null : <p className="muted">{t("txn.fees_follow")}</p>}
        <Alert testId={ERROR} failure={asking === "scope" ? null : saving.failure} />
        <div className="actions">
          <Button testId={KEEP} blocked={state.rows.length === 1 ? t("txn.keep_two") : reason} onClick={() => { setAsking("keep"); }}>{t("txn.template_keep")}</Button>
          <Button testId={CANCEL} onClick={() => { if (state === before) { onCancel(); } else { setAsking("leave"); } }}>{t("kit.cancel")}</Button>
          <Button type="submit" variant="primary" testId={SAVE} busy={saving.busy} blocked={reason}>{t("txn.save")}</Button>
        </div>
      </form>
      {asking === null ? null : (
        <Question asking={asking} before={before} state={state} save={save} catalog={catalog} actions={actions} saving={saving} onClose={() => { setAsking(null); }} onSend={send} onLeave={onCancel} />
      )}
    </>
  );
}

/** The dialogs of the editor. They stay out of its form, because they hold forms. */
function Question({ asking, before, state, save, catalog, actions, saving, onClose, onSend, onLeave }: {
  readonly asking: Asking;
  readonly before: SplitState;
  readonly state: SplitState;
  readonly save: AllocationSave;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly saving: Action;
  readonly onClose: () => void;
  readonly onSend: (body: Ready) => void;
  readonly onLeave: () => void;
}) {
  const { t } = useTranslation();
  if (asking === "leave") {
    return <Dialog title={t("kit.dialog.unsaved")} testId={LEAVING} first="cancel" cancel={t("kit.dialog.stay")} onClose={onClose} actions={<Button variant="danger" onClick={onLeave}>{t("kit.dialog.discard")}</Button>} />;
  }
  if (!save.ok) {
    return null;
  }
  return asking === "keep" ? <KeepTemplate parts={save.allocations} actions={actions} onClose={onClose} /> : (
    <ScopeDialog
      before={scopeSummary(before.rows, before.total).byScope}
      after={scopeSummary(state.rows, state.total).byScope}
      count={1}
      totalMinor={state.total}
      catalog={catalog}
      busy={saving.busy}
      failure={saving.failure}
      onCancel={onClose}
      onConfirm={() => { onSend(save); }}
    />
  );
}

/** A new part takes the focus. Without the part that had it, the focus goes to the last one. */
function useRowFocus(box: RefObject<HTMLElement | null>, { rows }: SplitState): void {
  const shown = useRef(rows.length);
  useEffect(() => {
    if (shown.current !== rows.length) {
      shown.current = rows.length;
      [...box.current?.querySelectorAll("fieldset") ?? []].at(-1)?.querySelector<HTMLElement>("input, select")?.focus();
    }
  }, [box, rows.length]);
}

/** Why the parts cannot be saved as they are, or null. */
function useReason(state: SplitState, save: AllocationSave, typed: Typed): string | null {
  const { t } = useTranslation();
  const locale = useLocale();
  if (state.rows.some((row) => !readable(typed.get(row.key), state, locale))) {
    return t("txn.fix_numbers");
  }
  if (save.ok) {
    return null;
  }
  const texts: Record<typeof save.reason, () => string> = {
    remainder: () => t("txn.fix_left"),
    percent: () => t("txn.fix_percents"),
    sign: () => t("txn.fix_sign"),
    label: () => t("txn.fix_labels"),
    tag: () => t("txn.fix_tags"),
    subcategory: () => t("txn.fix_wait"),
  };
  return texts[save.reason]();
}

function readable(text: string | undefined, state: SplitState, locale: Locale): boolean {
  return text === undefined || (state.mode === "percent" ? parsePercent(text) !== null : amountOf(text, state.total, locale) !== null);
}

/** A part of an expense is negative, so a number without a sign gets the minus. */
function amountOf(text: string, total: number, locale: Locale): number | null {
  const read = parseMinor(text, locale);
  if (!read.ok) {
    return null;
  }
  return total < 0 && read.minor > 0 ? -read.minor : read.minor;
}

function Left({ state, locale }: { readonly state: SplitState; readonly locale: Locale }) {
  const { t } = useTranslation();
  const left = remainder(state.total, state.rows.map((row) => row.amountMinor));
  const percents = state.rows.reduce((sum, row) => sum + row.percent, 0);
  return (
    <p role="status" className="split-left" data-testid={LEFT}>
      {state.mode === "percent" ? <span>{t("txn.percent_sum", { sum: percents })}</span> : null}
      <span>{t("txn.remainder", { amount: formatMinor(left, locale) })}</span>
    </p>
  );
}

function Part({ row, index, state, catalog, subcategories, typed, onTyped, onChange }: {
  readonly row: SplitRow;
  readonly index: number;
  readonly state: SplitState;
  readonly catalog: TxnCatalog;
  readonly subcategories: Subcategories;
  readonly typed: Typed;
  readonly onTyped: (typed: Typed) => void;
  readonly onChange: (event: SplitEvent) => void;
}) {
  const { t } = useTranslation();
  const { key } = row;
  const label: PartLabel = { scope: row.scopeId, category: row.categoryId, subcategory: row.subcategoryId, beneficiaryId: row.beneficiaryId, tags: row.tagNames };
  return (
    <fieldset className="part">
      <legend>{t("txn.part", { index: index + 1 })}</legend>
      <Share row={row} state={state} typed={typed} onTyped={onTyped} onChange={onChange} />
      <PartFields by="id" value={label} catalog={catalog} subcategories={subcategories.rows} onChange={(next) => { onChange(eventOf(key, next)); }}>
        <Field label={t("txn.note")}>
          {(control) => <input {...control} type="text" maxLength={LONGEST_NOTE} value={row.note} onChange={(event) => { onChange({ type: "note", key, note: event.target.value }); }} />}
        </Field>
      </PartFields>
      {state.rows.length === 1 ? null : (
        <Button variant="quiet" aria-label={t("txn.part_remove", { index: index + 1 })} onClick={() => { onChange({ type: "remove", key }); }}>{t("txn.remove")}</Button>
      )}
    </fieldset>
  );
}

function eventOf(key: string, change: LabelChange): SplitEvent {
  switch (change.name) {
    case "scope":
      return { type: "scope", key, scopeId: change.value };
    case "category":
      return { type: "category", key, categoryId: change.value };
    case "subcategory":
      return { type: "subcategory", key, subcategoryId: change.value };
    case "beneficiaryId":
      return { type: "beneficiary", key, beneficiaryId: change.value };
    case "tags":
      return { type: "tags", key, tagNames: change.value };
  }
}

/** The amount of a part, or its percent with the amount that it gives. */
function Share({ row, state, typed, onTyped, onChange }: {
  readonly row: SplitRow;
  readonly state: SplitState;
  readonly typed: Typed;
  readonly onTyped: (typed: Typed) => void;
  readonly onChange: (event: SplitEvent) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { key } = row;
  const text = typed.get(key);
  const type = (next: string) => {
    onTyped(new Map(typed).set(key, next));
    const percent = parsePercent(next);
    const amountMinor = amountOf(next, state.total, locale);
    if (state.mode === "percent" && percent !== null) {
      onChange({ type: "percent", key, percent });
    }
    if (state.mode === "amount" && amountMinor !== null) {
      onChange({ type: "amount", key, amountMinor });
    }
  };
  /** Leaving the field shows the number as it was read, with its sign. */
  const settle = () => {
    if (text !== undefined && readable(text, state, locale)) {
      onTyped(new Map([...typed].filter(([other]) => other !== key)));
    }
  };
  if (state.mode === "amount") {
    return <div className="part-share" onBlur={settle}><MoneyField label={t("txn.amount")} text={text ?? formatMinor(row.amountMinor, locale)} onText={type} /></div>;
  }
  return (
    <div className="part-share" onBlur={settle}>
      <Field label={t("txn.share")} error={readable(text, state, locale) ? null : t("txn.percent_whole")}>
        {(control) => <input {...control} type="text" inputMode="numeric" value={text ?? String(row.percent)} onChange={(event) => { type(event.target.value); }} />}
      </Field>
      <MoneyCell minor={row.amountMinor} />
    </div>
  );
}
