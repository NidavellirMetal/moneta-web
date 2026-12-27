import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import type { Failure } from "../../api/outcome.ts";
import { reportValue } from "../../app/actions.ts";
import { formatMinor, parseMinor, type Locale } from "../../domain/format.ts";
import { parsePercent, reduceSplit, remainder, type SplitState } from "../../domain/split.ts";
import { allocationSave } from "../../domain/txnDraft.ts";
import { labelText, splitFrom, type TxnCatalog, type TxnDetail } from "../../domain/txnRead.ts";
import { useLocale } from "../kit/useLocale.ts";
import { MoneyInput } from "../MoneyInput.tsx";
import { useAction } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const NOTICE = "txn-notice";

/** The parts of a line, as fields. */
export function SplitForm({ line, catalog, onSave, onSaved, onCancel }: {
  readonly line: TxnDetail;
  readonly catalog: TxnCatalog;
  readonly onSave: (body: Parameters<LedgerActions["save"]>[1]) => Promise<TxnDetail | Failure>;
  readonly onSaved: (line: TxnDetail) => void;
  readonly onCancel: () => void;
}) {
  const locale = useLocale();
  const [before] = useState(() => splitFrom(line, new Map(catalog.tags.map((tag) => [tag.id, tag.name]))));
  const [split, setSplit] = useState(before);
  const [confirming, setConfirming] = useState(false);
  const saving = useAction(line.id);
  const save = allocationSave(split, before.rows, catalog.scopes, catalog.categories, catalog.tags);
  return (
    <>
      <Alert testId={NOTICE} failure={saving.failure} />
      <Form
        split={split}
        catalog={catalog}
        locale={locale}
        blocked={save.ok ? null : save.reason}
        confirming={confirming && save.ok && save.attestation !== null}
        onChange={(event) => { setSplit(reduceSplit(split, event)); setConfirming(false); }}
        onCancel={onCancel}
        onSave={() => {
          if (save.ok && save.attestation !== null && !confirming) {
            setConfirming(true);
          } else if (save.ok) {
            saving.run(() => onSave(save), onSaved);
          }
        }}
      />
    </>
  );
}

function Form({
  split,
  catalog,
  locale,
  blocked,
  confirming,
  onChange,
  onSave,
  onCancel,
}: {
  readonly split: SplitState;
  readonly catalog: TxnCatalog;
  readonly locale: Locale;
  readonly blocked: "remainder" | "subcategory" | "catalog" | "sign" | "percent" | null;
  readonly confirming: boolean;
  readonly onChange: (event: Parameters<typeof reduceSplit>[1]) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation();
  const gap = remainder(split.total, split.rows.map((row) => row.amountMinor));
  return (
    <form className="import-form" data-testid="txn-split" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
      <p data-testid="txn-remainder">{t("txn.remainder", { amount: formatMinor(gap, locale) })}</p>
      {blocked === "subcategory" ? <p data-testid="txn-hold">{t("txn.hold")}</p> : null}
      {blocked === "sign" ? <p data-testid="txn-sign">{t("txn.sign")}</p> : null}
      {blocked === "percent" ? <p data-testid="txn-unapplied">{t("txn.unapplied")}</p> : null}
      {blocked === "catalog" ? <p data-testid="txn-catalog">{t("txn.catalog")}</p> : null}
      {split.rows.map((row) => (
        <div key={row.key}>
          <label>
            <span>{t("txn.amount")}</span>
            <MoneyInput
              locale={locale}
              text={formatMinor(row.amountMinor, locale)}
              testId={`txn-amount-${row.key}`}
              onText={(text) => {
                const parsed = parseMinor(text, locale);
                if (parsed.ok) {
                  onChange({ type: "amount", key: row.key, amountMinor: parsed.minor });
                }
              }}
            />
          </label>
          <label>
            <span>{t("txn.scope")}</span>
            <select
              data-testid={`txn-scope-${row.key}`}
              value={row.scopeId}
              onChange={reportValue((scopeId) => { onChange({ type: "scope", key: row.key, scopeId }); })}
            >
              <option value="">{t("txn.none")}</option>
              {catalog.scopes.map((scope) => (
                <option key={scope.id} value={scope.id}>{labelText(scope.label, locale)}</option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("txn.category")}</span>
            <select
              data-testid={`txn-category-${row.key}`}
              value={row.categoryId}
              onChange={reportValue((categoryId) => { onChange({ type: "category", key: row.key, categoryId }); })}
            >
              <option value="">{t("txn.none")}</option>
              {catalog.categories.map((category) => (
                <option key={category.id} value={category.id}>{labelText(category.label, locale)}</option>
              ))}
            </select>
          </label>
          {split.mode === "percent" ? (
            <label>
              <span>{t("txn.share")}</span>
              <input
                data-testid={`txn-percent-${row.key}`}
                value={String(row.percent)}
                onChange={reportValue((text) => {
                  const percent = parsePercent(text);
                  if (percent !== null) {
                    onChange({ type: "percent", key: row.key, percent });
                  }
                })}
              />
            </label>
          ) : null}
          <label>
            <span>{t("txn.note")}</span>
            <input
              data-testid={`txn-note-${row.key}`}
              value={row.note}
              onChange={reportValue((note) => { onChange({ type: "note", key: row.key, note }); })}
            />
          </label>
          <button data-testid={`txn-remove-${row.key}`} type="button" onClick={() => { onChange({ type: "remove", key: row.key }); }}>
            {t("txn.remove")}
          </button>
        </div>
      ))}
      <button data-testid="txn-equal" type="button" onClick={() => { onChange({ type: "equal" }); }}>{t("txn.equal")}</button>
      <button data-testid="txn-percent" type="button" onClick={() => { onChange({ type: "percentMode" }); }}>{t("txn.percent")}</button>
      <button data-testid="txn-apply-percent" type="button" onClick={() => { onChange({ type: "applyPercent" }); }}>{t("txn.apply_percent")}</button>
      <button data-testid="txn-add" type="button" onClick={() => { onChange({ type: "add" }); }}>{t("txn.add")}</button>
      {confirming ? (
        <button data-testid="txn-confirm-scope" type="submit">{t("txn.confirm_scope")}</button>
      ) : (
        <button data-testid="txn-save" type="submit" disabled={blocked !== null}>{t("txn.save")}</button>
      )}
      <button data-testid="txn-cancel" type="button" onClick={onCancel}>{t("kit.cancel")}</button>
    </form>
  );
}
