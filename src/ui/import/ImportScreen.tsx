import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import { IMPORT_HREF, IMPORT_TABS, importTab, type ImportTab } from "../../domain/importWizard.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { History } from "./History.tsx";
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
  const labels: Readonly<Record<ImportTab, string>> = { file: t("nav.import"), history: t("import.history") };
  return (
    <>
      <Tabs
        label={t("import.tabs")}
        testId={TABS}
        current={tab}
        items={IMPORT_TABS.map((id) => ({ id, label: labels[id], href: IMPORT_HREF[id] }))}
        onNavigate={props.onNavigate}
      />
      {tab === "history" ? <History actions={props.actions} onNavigate={props.onNavigate} /> : <Choices {...props} />}
    </>
  );
}

function Choices({ actions, onNavigate }: ImportProps) {
  const { t } = useTranslation();
  const catalog = useLoad(actions.catalog);
  if (catalog.value === null) {
    return <Waiting prefix={IMPORT} what={t("import.what")} failure={catalog.failure} onRetry={catalog.reload} />;
  }
  if (catalog.value.accounts.length === 0) {
    return <EmptyState testId={NO_ACCOUNT} text={t("import.no_account")} />;
  }
  return (
    <>
      <Reloaded prefix={IMPORT} what={t("import.what")} load={catalog} />
      <Upload catalog={catalog.value} actions={actions} onNavigate={onNavigate} />
    </>
  );
}
