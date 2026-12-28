import { useTranslation } from "react-i18next";

import { windowReady, type RunWindow } from "../../domain/reclassify.ts";
import { Field } from "../kit/Field.tsx";
import { PickField } from "../PickField.tsx";

const FROM = "run-from";
const TO = "run-to";
const ACCOUNT = "run-account";
const MANUAL = "run-manual";

export const EMPTY_WINDOW: RunWindow = { from: "", to: "", accountId: "", includeManual: false };

/** The registered lines that the rules run over. */
export function WindowFields({ value, accounts, onChange }: {
  readonly value: RunWindow;
  readonly accounts: readonly { readonly id: string; readonly name: string }[];
  readonly onChange: (value: RunWindow) => void;
}) {
  const { t } = useTranslation();
  const backwards = value.from !== "" && value.to !== "" && !windowReady(value);
  return (
    <>
      <Field label={t("run.from")}>
        {(control) => <input {...control} type="date" data-testid={FROM} value={value.from} onChange={(event) => { onChange({ ...value, from: event.target.value }); }} />}
      </Field>
      <Field label={t("run.to")} error={backwards ? t("run.backwards") : null}>
        {(control) => <input {...control} type="date" data-testid={TO} value={value.to} onChange={(event) => { onChange({ ...value, to: event.target.value }); }} />}
      </Field>
      <PickField label={t("txn.account")} testId={ACCOUNT} value={value.accountId} options={accounts} empty={t("run.every_account")} onPick={(accountId) => { onChange({ ...value, accountId }); }} />
      <label>
        <input type="checkbox" data-testid={MANUAL} checked={value.includeManual} onChange={(event) => { onChange({ ...value, includeManual: event.target.checked }); }} />
        <span>{t("run.manual")}</span>
      </label>
      {value.includeManual ? <p className="field-help">{t("run.manual_note")}</p> : null}
    </>
  );
}
