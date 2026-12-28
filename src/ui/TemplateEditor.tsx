import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../api/ledger.ts";
import { preventThen } from "../app/actions.ts";
import { formatMinor, parseMinor, type Locale } from "../domain/format.ts";
import { MOST_PARTS } from "../domain/split.ts";
import {
  LONGEST_NAME, parseBasisPoints, parseWeight, percentText, SHARES, templateProblem,
  type Share, type SplitTemplate, type TemplatePart,
} from "../domain/templates.ts";
import type { TxnCatalog } from "../domain/txnRead.ts";
import { codeLabel } from "../domain/review.ts";
import type { Subcategory } from "../domain/txnRead.ts";
import { errorText } from "../i18n/messages.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { Field, MoneyField } from "./kit/Field.tsx";
import { MoneyCell } from "./kit/MoneyCell.tsx";
import { useToast } from "./kit/Toast.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { PartFields, type LabelChange, type PartLabel } from "./PartFields.tsx";
import { useAction, useDebounced, useLoad } from "./remote.ts";
import { Alert } from "./Remote.tsx";
import { useSubcategories } from "./useSubcategories.ts";

const FORM = "template-form";
const NAME = "template-name";
const SAVE = "template-save";
const SAMPLE = "template-sample";
const PAUSE_MS = 400;
/** The amount that shows what a new template does. */
const FIRST_SAMPLE = -10_000;

/** One part as it is typed. */
interface Draft {
  readonly key: number;
  readonly share: Share;
  readonly text: string;
  readonly label: PartLabel;
}

const BLANK: PartLabel = { scope: "", category: "", subcategory: null, beneficiaryId: null, tags: [] };

const KINDS: Readonly<Record<Share, "txn.share_percent" | "txn.share_fixed" | "txn.share_ratio" | "txn.share_remainder">> = {
  percent: "txn.share_percent",
  fixed: "txn.share_fixed",
  ratio: "txn.share_ratio",
  remainder: "txn.share_remainder",
};

function draftOf(part: TemplatePart, key: number, locale: Locale): Draft {
  const { share, value } = part;
  const texts: Record<Share, string> = { percent: percentText(value, locale), fixed: formatMinor(value, locale), ratio: String(value), remainder: "" };
  return {
    key,
    share,
    text: texts[share],
    label: { scope: part.scopeCode, category: part.categoryCode, subcategory: part.subcategoryCode, beneficiaryId: part.beneficiaryId, tags: part.tags },
  };
}

/** A new template starts with two parts, because one part cuts nothing. */
function draftsOf(template: SplitTemplate | null, locale: Locale): readonly Draft[] {
  return template?.parts.map((part, index) => draftOf(part, index, locale)) ?? [
    { key: 0, share: "percent", text: percentText(5000, locale), label: BLANK },
    { key: 1, share: "remainder", text: "", label: BLANK },
  ];
}

/** The number of a typed part, or null when it cannot be read. */
function valueOf({ share, text }: Draft, locale: Locale): number | null {
  if (share === "remainder") {
    return 0;
  }
  if (share === "fixed") {
    const read = parseMinor(text, locale);
    return read.ok && read.minor >= 0 ? read.minor : null;
  }
  return share === "percent" ? parseBasisPoints(text) : parseWeight(text);
}

function partsOf(drafts: readonly Draft[], locale: Locale): readonly TemplatePart[] | null {
  const parts = drafts.flatMap((draft): TemplatePart[] => {
    const value = valueOf(draft, locale);
    const { label, share } = draft;
    return value === null ? [] : [{
      share, value, scopeCode: label.scope, categoryCode: label.category, subcategoryCode: label.subcategory, beneficiaryId: label.beneficiaryId, tags: label.tags,
    }];
  });
  return parts.length === drafts.length ? parts : null;
}

/** Name a template and say how it cuts a line. */
export function TemplateEditor({ template, catalog, actions, onClose, onSaved }: {
  /** Null for a new one. */
  readonly template: SplitTemplate | null;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const given = template?.name ?? "";
  const [name, setName] = useState(given);
  const [first] = useState(() => draftsOf(template, locale));
  const [drafts, setDrafts] = useState(first);
  const nextKey = useRef(first.length);
  const saving = useAction();
  const subcategories = useSubcategories(actions, drafts.map((draft) => catalog.categories.find((row) => row.code === draft.label.category)?.id ?? ""));
  const parts = partsOf(drafts, locale);
  const reason = useReason(name, parts);
  const change = (key: number, patch: Partial<Draft>) => { setDrafts(drafts.map((draft) => draft.key === key ? { ...draft, ...patch } : draft)); };
  const add = () => {
    const key = nextKey.current;
    nextKey.current += 1;
    setDrafts([...drafts, { key, share: "percent", text: "", label: BLANK }]);
  };
  const save = () => {
    if (reason === null && parts !== null) {
      saving.run(() => actions.templates.save(template?.id ?? null, name.trim(), parts), () => {
        toast({ text: t("txn.template_kept") });
        onSaved();
      });
    }
  };
  const changed = drafts !== first || name !== given;
  return (
    <form className="split-editor card" data-testid={FORM} onSubmit={preventThen(save)}>
      <Field label={t("txn.template_name")}>
        {(control) => <input {...control} type="text" data-testid={NAME} maxLength={LONGEST_NAME} value={name} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
      <Alert failure={subcategories.failure} onRetry={subcategories.retry} />
      {drafts.map((draft, index) => (
        <DraftFields
          key={draft.key}
          draft={draft}
          index={index}
          catalog={catalog}
          subcategories={subcategories.rows}
          onChange={(patch) => { change(draft.key, patch); }}
          onRemove={drafts.length === 1 ? null : () => { setDrafts(drafts.filter((item) => item.key !== draft.key)); }}
        />
      ))}
      <div className="actions">
        <Button blocked={drafts.length < MOST_PARTS ? null : t("txn.parts_most", { most: MOST_PARTS })} onClick={add}>{t("txn.add_part")}</Button>
      </div>
      <Sample parts={templateProblem(parts ?? []) === null ? parts : null} catalog={catalog} actions={actions} />
      <Alert failure={saving.failure} />
      <Foot changed={changed} reason={reason} busy={saving.busy} onClose={onClose} />
    </form>
  );
}

/** Save, or leave. Leaving asks first when there is something to lose. */
function Foot({ changed, reason, busy, onClose }: {
  readonly changed: boolean;
  readonly reason: string | null;
  readonly busy: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="actions">
      <Button onClick={() => { if (changed) { setLeaving(true); } else { onClose(); } }}>{t("kit.cancel")}</Button>
      <Button type="submit" variant="primary" testId={SAVE} busy={busy} blocked={reason}>{t("txn.save")}</Button>
      {leaving ? (
        <Dialog title={t("kit.dialog.unsaved")} first="cancel" cancel={t("kit.dialog.stay")} onClose={() => { setLeaving(false); }} actions={<Button variant="danger" onClick={onClose}>{t("kit.dialog.discard")}</Button>} />
      ) : null}
    </div>
  );
}

/** Why the template cannot be saved as it is, or null. */
function useReason(name: string, parts: readonly TemplatePart[] | null): string | null {
  const { t, i18n } = useTranslation();
  if (name.trim() === "") {
    return t("txn.template_name_first");
  }
  if (parts === null) {
    return t("txn.fix_numbers");
  }
  const problem = templateProblem(parts);
  if (problem === "labels") {
    return t("txn.fix_labels");
  }
  return problem === null ? null : errorText(i18n, problem);
}

function DraftFields({ draft, index, catalog, subcategories, onChange, onRemove }: {
  readonly draft: Draft;
  readonly index: number;
  readonly catalog: TxnCatalog;
  readonly subcategories: readonly Subcategory[];
  readonly onChange: (patch: Partial<Draft>) => void;
  /** Null for the only part. */
  readonly onRemove: (() => void) | null;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="part">
      <legend>{t("txn.part", { index: index + 1 })}</legend>
      <Field label={t("txn.share_kind")}>
        {(control) => (
          <select {...control} value={draft.share} onChange={(event) => { onChange({ share: SHARES.find((share) => share === event.target.value) ?? "remainder", text: "" }); }}>
            {SHARES.map((share) => <option key={share} value={share}>{t(KINDS[share])}</option>)}
          </select>
        )}
      </Field>
      <ValueField draft={draft} onText={(text) => { onChange({ text }); }} />
      <PartFields by="code" value={draft.label} catalog={catalog} subcategories={subcategories} onChange={(next) => { onChange({ label: relabel(draft.label, next) }); }} />
      {onRemove === null ? null : <Button variant="quiet" aria-label={t("txn.part_remove", { index: index + 1 })} onClick={onRemove}>{t("txn.remove")}</Button>}
    </fieldset>
  );
}

/** A subcategory belongs to its category, so another category takes it away. */
function relabel(label: PartLabel, { name, value }: LabelChange): PartLabel {
  return { ...label, [name]: value, ...(name === "category" ? { subcategory: null } : {}) };
}

function ValueField({ draft, onText }: { readonly draft: Draft; readonly onText: (text: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (draft.share === "remainder") {
    return null;
  }
  if (draft.share === "fixed") {
    return <MoneyField label={t("txn.amount")} help={t("txn.fixed_help")} text={draft.text} onText={onText} />;
  }
  const percent = draft.share === "percent";
  const wrong = draft.text !== "" && valueOf(draft, locale) === null;
  return (
    <Field label={percent ? t("txn.share") : t("txn.weight")} error={wrong ? t(percent ? "txn.percent_wrong" : "txn.weight_wrong") : null}>
      {(control) => <input {...control} type="text" inputMode={percent ? "decimal" : "numeric"} value={draft.text} onChange={(event) => { onText(event.target.value); }} />}
    </Field>
  );
}

/** What the template does with one amount, from the engine. */
function Sample({ parts, catalog, actions }: {
  /** Null while they cannot be used. */
  readonly parts: readonly TemplatePart[] | null;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [text, setText] = useState(() => formatMinor(FIRST_SAMPLE, locale));
  const amount = parseMinor(text, locale);
  const wanted = useDebounced(parts === null || !amount.ok ? "" : JSON.stringify({ amount: amount.minor, parts }), PAUSE_MS);
  const { preview } = actions.templates;
  const read = useCallback(() => {
    const given = JSON.parse(wanted) as { readonly amount: number; readonly parts: readonly TemplatePart[] };
    return preview(given.amount, { parts: given.parts });
  }, [preview, wanted]);
  const tried = useLoad(wanted === "" ? null : read, { keep: true });
  return (
    <div className="line-form">
      <MoneyField label={t("txn.template_sample")} testId={SAMPLE} text={text} onText={setText} />
      <Alert failure={tried.failure} onRetry={tried.reload} />
      {tried.value === null || tried.failure !== null || parts === null ? null : (
        <ul className="lines" aria-label={t("txn.template_result")}>
          {tried.value.shares.map((share, index) => (
            <li key={String(index)}>
              <span className="lines-main">{`${codeLabel(catalog.scopes, share.scopeCode, locale)} · ${codeLabel(catalog.categories, share.categoryCode, locale)}`}</span>
              <MoneyCell minor={share.amountMinor} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
