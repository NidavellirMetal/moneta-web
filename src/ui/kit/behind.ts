import { createContext } from "react";

/** The page is kept behind the sign-in form, so it must neither take the focus nor answer a key. */
export const Behind = createContext(false);
