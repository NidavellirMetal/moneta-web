import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { TaxSubcategory } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { SelectField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import type { OverProps } from "./props.ts";

const DIALOG = "tax-merging";
const INTO = "tax-merge-into";
const COUNT = "tax-merge-count";
const COUNT_FAILED = "tax-merge-count-error";

/** Join two subcategories of one category. The count is read first, because this cannot be undone. */
export function MergeDialog({ row, tree, actions, onSaved, onClose }: OverProps & { readonly row: TaxSubcategory }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const merging = useAction(row.id);
  const counted = useLoad(useCallback(() => actions.countLines(row.id), [actions, row.id]));
  const targets = tree.subcategories
    .filter((item) => item.categoryId === row.categoryId && item.id !== row.id && item.active)
    .map((item) => ({ id: item.id, name: labelText(item.label, locale) }));
  const [into, setInto] = useState("");
  const name = labelText(row.label, locale);
  const target = targets.find((item) => item.id === into)?.name ?? "";
  const merge = () => {
    merging.run(() => actions.merge(row.id, into), () => {
      onClose();
      onSaved();
      toast({ text: t("tax.merged", { name, into: target }) });
    });
  };
  const blocked = into === "" ? t("tax.merge_choose") : null;
  return (
    <Dialog
      title={t("tax.merge_name", { name })}
      description={t("tax.merge_text", { name })}
      testId={DIALOG}
      first="cancel"
      busy={merging.busy}
      onClose={onClose}
      actions={<Button variant="danger" busy={merging.busy} blocked={counted.value === null ? t("tax.merge_counting") : blocked} onClick={merge}>{t("tax.merge")}</Button>}
    >
      <div className="dialog-fields">
        <SelectField label={t("tax.merge_into")} testId={INTO} value={into} options={[{ id: "", name: t("cash.choose") }, ...targets]} onPick={setInto} />
      </div>
      <p role="status" data-testid={COUNT}>{counted.value === null || into === "" ? null : t("tax.merge_count", { count: counted.value.count, name, into: target })}</p>
      <Alert testId={COUNT_FAILED} failure={counted.failure} onRetry={counted.reload} />
      <Alert failure={merging.failure} />
    </Dialog>
  );
}
