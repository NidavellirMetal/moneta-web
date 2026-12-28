import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import type { Profile } from "../../domain/importRead.ts";
import { IMPORT_HREF, IMPORT_TABS, importTab, type ImportTab } from "../../domain/importWizard.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { History } from "./History.tsx";
import { Profiles } from "./Profiles.tsx";
import { Upload } from "./Upload.tsx";

const IMPORT = "import";
const TABS = "import-tabs";
const NO_ACCOUNT = "import-no-account";

interface ImportProps {
  readonly path: string;
  readonly actions: ImportActions;
  readonly onNavigate: (path: string) => void;
}

/** Send a file, and see the ones that were sent. Confirmation happens on Review. */
export function ImportScreen(props: ImportProps) {
  const { t } = useTranslation();
  const tab = importTab(props.path);
  const labels: Readonly<Record<ImportTab, string>> = { file: t("nav.import"), history: t("import.history"), profiles: t("import.profiles") };
  return (
    <>
      <Tabs
        label={t("import.tabs")}
        testId={TABS}
        current={tab}
        items={IMPORT_TABS.map((id) => ({ id, label: labels[id], href: IMPORT_HREF[id] }))}
        onNavigate={props.onNavigate}
      />
      {tab === "history" ? <History actions={props.actions} onNavigate={props.onNavigate} /> : <Choices {...props} tab={tab} />}
    </>
  );
}

function Choices({ tab, actions, onNavigate }: ImportProps & { readonly tab: ImportTab }) {
  const { t } = useTranslation();
  const catalog = useLoad(actions.catalog);
  if (catalog.value === null) {
    return <Waiting prefix={IMPORT} what={t("import.what")} failure={catalog.failure} onRetry={catalog.reload} />;
  }
  const { accounts } = catalog.value;
  const onProfiles = (profiles: readonly Profile[]) => { catalog.replace({ accounts, profiles }); };
  if (accounts.length === 0) {
    return <EmptyState testId={NO_ACCOUNT} text={t("import.no_account")} />;
  }
  return (
    <>
      <Reloaded prefix={IMPORT} what={t("import.what")} load={catalog} />
      {tab === "profiles"
        ? <Profiles catalog={catalog.value} actions={actions} onProfiles={onProfiles} />
        : <Upload catalog={catalog.value} actions={actions} onProfiles={onProfiles} onNavigate={onNavigate} />}
    </>
  );
}
