import { useTranslation } from "react-i18next";

import { reportHref, TREND_DIMENSIONS, type Overlay, type ReportQuery } from "../../domain/reports.ts";
import { Field } from "../kit/Field.tsx";
import { SearchField } from "../kit/FilterBar.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import type { SeriesGroup } from "./useSeries.ts";

const DIMENSION = "reports-dimension";
const KEY = "reports-key";
const YEARS = "reports-years";

const DIM_KEY = {
  category: "reports.dim_category",
  subcategory: "reports.dim_subcategory",
  tag: "reports.dim_tag",
  beneficiary: "reports.dim_beneficiary",
  merchant: "reports.dim_merchant",
} as const;

const OVERLAYS: Readonly<Record<string, Overlay>> = { one: 1, three: 3 };

/** What the trend is about, and over how many years. Each choice is a new address. */
export function SeriesFields({ query, groups, onNavigate }: {
  readonly query: ReportQuery;
  readonly groups: readonly SeriesGroup[];
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const go = (change: Partial<ReportQuery>) => { onNavigate(reportHref({ ...query, ...change })); };
  const name = t(DIM_KEY[query.dimension]);
  return (
    <div className="filter-fields">
      <Field label={t("reports.dimension")}>
        {(control) => (
          <select
            {...control}
            data-testid={DIMENSION}
            value={query.dimension}
            onChange={(event) => { go({ dimension: TREND_DIMENSIONS.find((item) => item === event.target.value) ?? "category", key: "" }); }}
          >
            {TREND_DIMENSIONS.map((item) => <option key={item} value={item}>{t(DIM_KEY[item])}</option>)}
          </select>
        )}
      </Field>
      {query.dimension === "merchant"
        ? <SearchField label={name} testId={KEY} value={query.key} onSearch={(text) => { go({ key: text.trim() }); }} />
        : <Series label={name} value={query.key} groups={groups} onPick={(key) => { go({ key }); }} />}
      <ToggleGroup
        label={t("reports.compare")}
        items={[{ id: "one", label: t("reports.one_year") }, { id: "three", label: t("reports.three_years") }]}
        value={query.years === 3 ? "three" : "one"}
        testId={YEARS}
        onChange={(id) => { go({ years: OVERLAYS[id] ?? 1 }); }}
      />
    </div>
  );
}

/** The series by name. A group without a heading is a plain list. */
function Series({ label, value, groups, onPick }: {
  readonly label: string;
  readonly value: string;
  readonly groups: readonly SeriesGroup[];
  readonly onPick: (key: string) => void;
}) {
  const { t } = useTranslation();
  const known = value === "" || groups.some((group) => group.options.some((option) => option.key === value));
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} data-testid={KEY} value={value} onChange={(event) => { onPick(event.target.value); }}>
          <option value="">{t("reports.choose")}</option>
          {known ? null : <option value={value}>{value}</option>}
          {groups.map((group) => {
            const options = group.options.map((option) => <option key={option.key} value={option.key}>{option.name}</option>);
            return group.name === "" ? options : <optgroup key={group.name} label={group.name}>{options}</optgroup>;
          })}
        </select>
      )}
    </Field>
  );
}
