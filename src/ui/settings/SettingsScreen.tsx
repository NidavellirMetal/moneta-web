import { useTranslation } from "react-i18next";

import type { SettingsActions } from "../../api/settings.ts";
import type { Locale } from "../../domain/format.ts";
import { SETTINGS_TABS, settingsHref, settingsTab } from "../../domain/settings.ts";
import { Tabs } from "../kit/Tabs.tsx";
import { ClassifierPart } from "./ClassifierPart.tsx";
import { Export } from "./Export.tsx";
import { Incomes } from "./Incomes.tsx";
import { Password } from "./Password.tsx";
import { Profile } from "./Profile.tsx";

const TABS = "set-tabs";

const TAB_KEY = { profile: "set.profile", inputs: "set.inputs", classifier: "set.classifier" } as const;

/** What belongs to the person who is signed in, and what the reports and the classifier need. */
export function SettingsScreen({ path, actions, onNavigate, onLocale, onEnded, now = new Date() }: {
  readonly path: string;
  readonly actions: SettingsActions;
  readonly onNavigate: (path: string) => void;
  readonly onLocale: (locale: Locale) => void;
  /** The session is over, because the password changed. */
  readonly onEnded: () => void;
  readonly now?: Date;
}) {
  const { t } = useTranslation();
  const tab = settingsTab(path);
  return (
    <>
      <Tabs
        label={t("set.pages")}
        items={SETTINGS_TABS.map((id) => ({ id, label: t(TAB_KEY[id]), href: settingsHref(id) }))}
        current={tab}
        testId={TABS}
        onNavigate={onNavigate}
      />
      {tab === "profile" ? (
        <>
          <Profile onLocale={onLocale} />
          <Password actions={actions} onEnded={onEnded} />
        </>
      ) : null}
      {tab === "inputs" ? (
        <>
          <Incomes actions={actions} now={now} />
          <Export actions={actions} now={now} />
        </>
      ) : null}
      {tab === "classifier" ? <ClassifierPart actions={actions} /> : null}
    </>
  );
}
