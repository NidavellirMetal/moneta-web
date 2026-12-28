import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Locale } from "../../domain/format.ts";
import { shortcutsOn, writeShortcuts } from "../../domain/shortcuts.ts";
import { Card } from "../kit/Card.tsx";
import { CheckField } from "../kit/Inputs.tsx";
import { LocaleChoice } from "../UserMenu.tsx";

const LOCALE = "set-locale";
const KEYS = "set-shortcuts";

/** The language, and the keys. The theme is in the menu with the name of the person. */
export function Profile({ onLocale }: { readonly onLocale: (locale: Locale) => void }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => shortcutsOn(localStorage));
  return (
    <Card title={t("set.person")}>
      <p aria-hidden="true">{t("login.language")}</p>
      <LocaleChoice testId={LOCALE} onLocale={onLocale} />
      <CheckField
        label={t("set.shortcuts")}
        help={t("set.shortcuts_help")}
        testId={KEYS}
        checked={on}
        onChange={(next) => {
          writeShortcuts(localStorage, next);
          setOn(next);
        }}
      />
    </Card>
  );
}
