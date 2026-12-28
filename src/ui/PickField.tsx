import { useTranslation } from "react-i18next";

import { Field } from "./kit/Field.tsx";

/**
 * One value from a short list, or none. A value of the address that is not in
 * the list is shown as it is.
 */
export function PickField<Id extends string>({ label, value, options, empty, testId, onPick }: {
  readonly label: string;
  readonly value: Id | "";
  readonly options: readonly { readonly id: Id; readonly name: string }[];
  /** The text for no value. */
  readonly empty?: string | undefined;
  readonly testId?: string | undefined;
  readonly onPick: (id: Id | "") => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} data-testid={testId} value={value} onChange={(event) => { onPick(options.find((option) => option.id === event.target.value)?.id ?? ""); }}>
          <option value="">{empty ?? t("txn.any")}</option>
          {value === "" || options.some((option) => option.id === value) ? null : <option value={value}>{value}</option>}
          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      )}
    </Field>
  );
}
