import { useTranslation } from "react-i18next";

import type { TaxonomyActions } from "../../api/taxonomy.ts";
import { TAXONOMY_TABS, taxonomyHref, taxonomyTab } from "../../domain/taxonomy.ts";
import { Tabs } from "../kit/Tabs.tsx";
import { Categories } from "./Categories.tsx";
import { Legacy } from "./Legacy.tsx";
import { Tags } from "./Tags.tsx";

const TABS = "tax-tabs";

const TAB_KEY = { categories: "tax.categories", tags: "tax.tags", legacy: "tax.legacy" } as const;

const VIEWS = { categories: Categories, tags: Tags, legacy: Legacy } as const;

/** What a line can be called: categories, tags, and the names of the old workbook. Nothing here registers a line. */
export function TaxonomyScreen({ path, actions, onNavigate }: {
  readonly path: string;
  readonly actions: TaxonomyActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const tab = taxonomyTab(path);
  const View = VIEWS[tab];
  return (
    <>
      <Tabs
        label={t("tax.pages")}
        items={TAXONOMY_TABS.map((id) => ({ id, label: t(TAB_KEY[id]), href: taxonomyHref(id) }))}
        current={tab}
        testId={TABS}
        onNavigate={onNavigate}
      />
      <View actions={actions} />
    </>
  );
}
