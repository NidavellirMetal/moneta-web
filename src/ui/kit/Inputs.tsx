import { useId, type HTMLInputAutoCompleteAttribute, type HTMLInputTypeAttribute } from "react";

import { Field } from "./Field.tsx";

/** One line of text, or a date, a number, or a password. */
export function TextField({ label, value, onText, help, error, testId, maxLength, type = "text", autoComplete }: {
  readonly label: string;
  readonly value: string;
  readonly onText: (value: string) => void;
  readonly help?: string | undefined;
  readonly error?: string | null | undefined;
  readonly testId?: string | undefined;
  readonly maxLength?: number | undefined;
  readonly type?: HTMLInputTypeAttribute | undefined;
  readonly autoComplete?: HTMLInputAutoCompleteAttribute | undefined;
}) {
  return (
    <Field label={label} help={help} error={error}>
      {(control) => (
        <input
          {...control}
          data-testid={testId}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          value={value}
          onChange={(event) => { onText(event.currentTarget.value); }}
        />
      )}
    </Field>
  );
}

/** One of a short list. */
export function SelectField<Id extends string>({ label, value, options, onPick, help, error, testId }: {
  readonly label: string;
  readonly value: Id;
  readonly options: readonly { readonly id: Id; readonly name: string }[];
  readonly onPick: (id: Id) => void;
  readonly help?: string | undefined;
  readonly error?: string | null | undefined;
  readonly testId?: string | undefined;
}) {
  const pick = (value: string) => {
    const option = options.find(({ id }) => id === value);
    if (option !== undefined) {
      onPick(option.id);
    }
  };
  return (
    <Field label={label} help={help} error={error}>
      {(control) => (
        <select {...control} data-testid={testId} value={value} onChange={(event) => { pick(event.currentTarget.value); }}>
          {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
    </Field>
  );
}

/** Yes or no. The text beside the box is its label. */
export function CheckField({ label, checked, onChange, help, testId }: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly help?: string | undefined;
  readonly testId?: string | undefined;
}) {
  const helpId = useId();
  return (
    <div className="field">
      <label className="check">
        <input
          type="checkbox"
          data-testid={testId}
          checked={checked}
          aria-describedby={help === undefined ? undefined : helpId}
          onChange={(event) => { onChange(event.currentTarget.checked); }}
        />
        <span>{label}</span>
      </label>
      {help === undefined ? null : <p id={helpId} className="field-help">{help}</p>}
    </div>
  );
}
