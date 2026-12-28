import { useEffect, useId, useRef, type ReactNode } from "react";

import { Icon } from "./Icon.tsx";
import { useDisclosure } from "./useDisclosure.ts";

/**
 * What a person can do with one row, behind one button. `children` gets
 * `then`, which closes the panel and puts the focus back on the button before
 * it acts, so that a dialog knows where to return. An action that is repeated,
 * such as "Subir", does not use it, and the panel stays.
 */
export function Menu({ label, testId, children }: {
  /** Names the row too, such as "Ações de Renda". */
  readonly label: string;
  readonly testId?: string | undefined;
  readonly children: (then: (act: () => void) => () => void) => ReactNode;
}) {
  const id = useId();
  const { open, close, toggle, trigger, around } = useDisclosure();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) {
      panel.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open]);
  const then = (act: () => void) => () => {
    close();
    act();
  };
  return (
    <div className="menu" {...around}>
      <button
        ref={trigger}
        type="button"
        className="btn btn-quiet menu-open"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid={testId}
        onClick={toggle}
      >
        <Icon name="more" />
      </button>
      {open ? <div ref={panel} id={id} className="menu-panel">{children(then)}</div> : null}
    </div>
  );
}
