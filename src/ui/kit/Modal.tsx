import { useContext, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject, type SyntheticEvent } from "react";

import { Behind } from "./behind.ts";

/**
 * A layer over the page, open while it is mounted. The browser keeps the focus
 * inside and the page behind it still. When it closes, the focus returns to the
 * control that opened it. `Dialog` and the palette are built on it. While the
 * page is behind the sign-in form the layer is closed and keeps its content,
 * because an open one would make that form inert.
 */
export function Modal({
  className,
  label,
  labelledBy,
  describedBy,
  testId,
  first,
  light = false,
  onClose,
  children,
}: {
  readonly className: string;
  /** The name, or the id of the element that names it. */
  readonly label?: string | undefined;
  readonly labelledBy?: string | undefined;
  readonly describedBy?: string | undefined;
  readonly testId?: string | undefined;
  /** What gets the focus when it opens. */
  readonly first: RefObject<HTMLElement | null>;
  /** A click beside it closes it. */
  readonly light?: boolean | undefined;
  /** The person asked to close it. It stays open until it is not rendered any more. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const layer = useRef<HTMLDialogElement>(null);
  const behind = useContext(Behind);
  useOpen(layer, first, behind);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // Before the browser closes it, which it does without a question.
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };
  const onClick = (event: MouseEvent) => {
    if (light && event.target === event.currentTarget) {
      onClose();
    }
  };
  return (
    <dialog
      ref={layer}
      className={className}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onCancel={(event) => { if (isOwn(event)) { event.preventDefault(); onClose(); } }}
      onClose={(event) => { if (isOwn(event) && !behind && !event.currentTarget.open) { event.currentTarget.showModal(); onClose(); } }}
    >
      {children}
    </dialog>
  );
}

/** Open it unless the page is behind the sign-in form, and give the focus back to where it was. */
function useOpen(layer: RefObject<HTMLDialogElement | null>, first: RefObject<HTMLElement | null>, behind: boolean): void {
  const opener = useRef<Element | null>(null);
  const left = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const dialog = layer.current;
    if (behind || dialog === null) {
      return undefined;
    }
    opener.current ??= document.activeElement;
    dialog.showModal();
    (left.current ?? first.current)?.focus();
    return () => {
      const { activeElement } = document;
      left.current = activeElement instanceof HTMLElement && dialog.contains(activeElement) ? activeElement : null;
      dialog.close();
    };
  }, [layer, first, behind]);
  // After the effect above, so the layer is closed when the opener gets the focus.
  useLayoutEffect(() => () => {
    if (opener.current instanceof HTMLElement && opener.current.isConnected) {
      opener.current.focus();
    }
  }, []);
}

/** A file field inside also sends `cancel`, and that one is not ours. */
function isOwn(event: SyntheticEvent): boolean {
  return event.target === event.currentTarget;
}
