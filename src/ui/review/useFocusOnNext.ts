import { useEffect, useRef, type RefObject } from "react";

/** After a decision the focus moves to the card that took the place of the decided one. */
export function useFocusOnNext(section: RefObject<HTMLElement | null>, id: string, present: readonly string[]): void {
  const before = useRef(id);
  useEffect(() => {
    if (before.current !== id && !present.includes(before.current)) {
      section.current?.focus();
      clearOfBar(section.current);
    }
    before.current = id;
  }, [section, id, present]);
  /* The card also changes its height when suggestions arrive or the split opens. */
  useEffect(() => {
    const card = section.current;
    const watch = new ResizeObserver(() => {
      if (card?.contains(document.activeElement) === true) {
        clearOfBar(card);
      }
    });
    if (card !== null) {
      watch.observe(card);
    }
    return () => { watch.disconnect(); };
  }, [section]);
}

/**
 * On a phone the confirm bar lies over the end of the card. When it covers a
 * part of a control, move the page back until that control is wholly under it.
 * One step is enough, because the rows of controls do not overlap.
 */
function clearOfBar(card: HTMLElement | null): void {
  const bar = card?.querySelector(".review-stick") ?? null;
  if (card === null || bar === null) {
    return;
  }
  const edge = bar.getBoundingClientRect().top;
  const cut = [...card.querySelectorAll("button, select, input, a, summary")]
    .filter((control) => !bar.contains(control))
    .map((control) => control.getBoundingClientRect())
    .filter((at) => at.top < edge && at.bottom > edge);
  if (cut.length > 0) {
    window.scrollBy(0, Math.floor(Math.min(...cut.map((at) => at.top)) - edge));
  }
}
