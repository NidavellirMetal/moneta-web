/** On or off, and it counts at once. A choice that waits for "Guardar" is a checkbox. */
export function Switch({ label, on, busy = false, testId, onChange }: {
  /** Names the thing too, such as "Ativa: Renda". */
  readonly label: string;
  readonly on: boolean;
  /** The request is running. The switch keeps its focus and ignores a click. */
  readonly busy?: boolean | undefined;
  readonly testId?: string | undefined;
  readonly onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-label={label}
      aria-checked={on}
      aria-disabled={busy ? true : undefined}
      data-testid={testId}
      onClick={() => {
        if (!busy) {
          onChange(!on);
        }
      }}
    />
  );
}
