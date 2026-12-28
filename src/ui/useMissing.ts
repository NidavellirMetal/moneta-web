import { useEffect, useState, type RefObject } from "react";

import { focusFirstInvalid } from "./kit/Field.tsx";

/** Count the refused tries, and put the focus on the first field with an error after each one. */
export function useMissing(form: RefObject<HTMLFormElement | null>) {
  const [tried, setTried] = useState(0);
  useEffect(() => {
    if (tried > 0 && form.current !== null) {
      focusFirstInvalid(form.current);
    }
  }, [tried, form]);
  const refuse = (empty: boolean) => {
    if (empty) {
      setTried((count) => count + 1);
    }
    return empty;
  };
  return { tried, refuse, forget: () => { setTried(0); } };
}
