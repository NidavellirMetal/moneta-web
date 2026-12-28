import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

/**
 * A button that opens a panel of controls. Esc, a click beside it, and leaving
 * it with Tab close it. Spread `around` on the element that holds both.
 */
export function useDisclosure() {
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const shut = useCallback(() => { setOpen(false); }, []);
  useClickBeside(box, open, shut);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (open && event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };
  const onBlur = (event: FocusEvent) => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
      setOpen(false);
    }
  };
  /** `close` puts the focus back on the button, for a choice that opens something else. */
  return { open, close, toggle: () => { setOpen(!open); }, trigger, around: { ref: box, onKeyDown, onBlur } };
}

function useClickBeside(box: RefObject<HTMLElement | null>, open: boolean, shut: () => void): void {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onPointer = (event: Event) => {
      if (event.target instanceof Node && box.current?.contains(event.target) !== true) {
        shut();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [box, open, shut]);
}
