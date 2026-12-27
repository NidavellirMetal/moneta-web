import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../api/ledger.ts";
import { isFailure, type Failure } from "../api/outcome.ts";
import type { SplitEvent } from "../domain/split.ts";
import { LONGEST_NAME, templateFrom, type KeepAs, type SplitTemplate, type TemplateShare } from "../domain/templates.ts";
import type { AllocationSave } from "../domain/txnDraft.ts";
import type { CodedChoice, TxnCatalog } from "../domain/txnRead.ts";
import { Button } from "./kit/Button.tsx";
import { Dialog } from "./kit/Dialog.tsx";
import { Field } from "./kit/Field.tsx";
import { useToast } from "./kit/Toast.tsx";
import { useAction, useLoad } from "./remote.ts";
import { Alert } from "./Remote.tsx";

const APPLY = "split-template";
const FORM = "split-keep-form";
const NAME = "split-keep-name";
const SAVE = "split-keep-save";
const KINDS = ["percent", "fixed"] as const;

type Allocations = (AllocationSave & { readonly ok: true })["allocations"];
type Rows = (SplitEvent & { readonly type: "parts" })["rows"];

/** Cut the line as a saved template does. The parts can still change before they are saved. */
export function ApplyTemplate({ total, catalog, actions, onRows }: {
  readonly total: number;
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly onRows: (rows: Rows) => void;
}) {
  const { t } = useTranslation();
  const templates = useLoad(actions.templates.list);
  const applying = useAction();
  const apply = (id: string) => {
    applying.run(() => rowsOf(total, id, catalog, actions), ({ rows }) => { onRows(rows); });
  };
  const rows: readonly SplitTemplate[] = templates.value?.rows ?? [];
  return (
    <>
      {rows.length === 0 ? null : (
        <Field label={t("txn.template_apply")}>
          {(control) => (
            <select {...control} data-testid={APPLY} value="" aria-disabled={applying.busy} onChange={(event) => { apply(event.target.value); }}>
              <option value="">{t("txn.choose")}</option>
              {rows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          )}
        </Field>
      )}
      <Alert failure={templates.failure} onRetry={templates.reload} />
      <Alert failure={applying.failure} />
    </>
  );
}

/** The engine answers with codes, and the editor holds ids. The subcategories are read for that. */
async function rowsOf(total: number, id: string, catalog: TxnCatalog, actions: LedgerActions): Promise<{ readonly rows: Rows } | Failure> {
  const tried = await actions.templates.preview(total, { id });
  if (isFailure(tried)) {
    return tried;
  }
  const idOf = (choices: readonly CodedChoice[], code: string | null) => choices.find((choice) => choice.code === code)?.id ?? "";
  const rows: Rows[number][] = [];
  for (const share of tried.shares) {
    const categoryId = idOf(catalog.categories, share.categoryCode);
    const read = share.subcategoryCode === null ? { rows: [] } : await actions.subcategories(categoryId);
    if (isFailure(read)) {
      return read;
    }
    rows.push({
      amountMinor: share.amountMinor,
      scopeId: idOf(catalog.scopes, share.scopeCode),
      categoryId,
      subcategoryId: idOf(read.rows, share.subcategoryCode) || null,
      beneficiaryId: share.beneficiaryId,
      tagNames: share.tags,
      tagsKnown: true,
      note: "",
      // The person chose the template, so a run of the rules leaves the line alone.
      source: "manual",
    });
  }
  return { rows };
}

function shareOf(part: Allocations[number]): TemplateShare {
  return {
    scopeCode: part.scope_code,
    categoryCode: part.category_code,
    subcategoryCode: part.subcategory_code,
    beneficiaryId: part.beneficiary_id,
    tags: part.tags,
    amountMinor: part.amount_minor,
  };
}

/** Keep the parts of the editor for other lines. */
export function KeepTemplate({ parts, actions, onClose }: { readonly parts: Allocations; readonly actions: LedgerActions; readonly onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [name, setName] = useState("");
  const [keep, setKeep] = useState<KeepAs>("percent");
  const saving = useAction();
  const texts = { percent: t("txn.keep_percent"), fixed: t("txn.keep_fixed") };
  const save = () => {
    if (name.trim() !== "") {
      saving.run(() => actions.templates.save(null, name.trim(), templateFrom(parts.map(shareOf), keep)), () => {
        toast({ text: t("txn.template_kept") });
        onClose();
      });
    }
  };
  return (
    <Dialog
      title={t("txn.template_keep")}
      description={t("txn.keep_text")}
      testId={FORM}
      busy={saving.busy}
      onClose={onClose}
      onSubmit={save}
      actions={<Button type="submit" variant="primary" testId={SAVE} busy={saving.busy} blocked={name.trim() === "" ? t("txn.template_name_first") : null}>{t("txn.save")}</Button>}
    >
      <Field label={t("txn.template_name")}>
        {(control) => <input {...control} type="text" data-testid={NAME} maxLength={LONGEST_NAME} value={name} onChange={(event) => { setName(event.target.value); }} />}
      </Field>
      <fieldset className="options">
        <legend>{t("txn.keep_as")}</legend>
        {KINDS.map((kind) => (
          <label key={kind}>
            <input type="radio" name={FORM} value={kind} checked={keep === kind} onChange={() => { setKeep(kind); }} />
            <span>{texts[kind]}</span>
          </label>
        ))}
      </fieldset>
      <Alert failure={saving.failure} />
    </Dialog>
  );
}
