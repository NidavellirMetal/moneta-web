import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { EVERY_RULE, LINTS, ORIGINS, STATES, type Lint, type RuleGroup, type RuleQuery } from "../../domain/rules.ts";
import { FilterBar, SearchField } from "../kit/FilterBar.tsx";
import type { Chip } from "../kit/look.ts";
import { PickField } from "../PickField.tsx";

const BAR = "rules-filters";
const SEARCH = "rules-search";

const STATE_TEXT = { on: "rule.state_on", off: "rule.state_off", archived: "rule.state_archived" } as const;

const ORIGIN_TEXT = {
  manual: "rule.origin_manual",
  from_transaction: "rule.origin_transaction",
  suggestion: "rule.origin_suggestion",
  imported: "rule.origin_imported",
} as const;

const LINT_TEXT = {
  unreachable: "bench.unreachable",
  conflict: "bench.conflict",
  never_matched: "bench.never_matched",
  high_override: "bench.high_override",
  stale_reference: "bench.stale_reference",
  broad_match: "bench.broad_match",
} as const;

/** The name of a problem. A code that is not known here stays as it is. */
export function lintName(t: TFunction, code: string): string {
  const known = LINTS.find((lint) => lint === code);
  return known === undefined ? code : t(LINT_TEXT[known]);
}

/** The filters of the list. Each one is in the address, but not the search text. */
export function RuleFilters({ query, groups, onChange }: {
  readonly query: RuleQuery;
  readonly groups: readonly RuleGroup[];
  readonly onChange: (query: RuleQuery) => void;
}) {
  const { t } = useTranslation();
  return (
    <FilterBar
      testId={BAR}
      value={query}
      empty={EVERY_RULE}
      chips={useChips(query, groups)}
      onChange={onChange}
      fields={(value, set) => (
        <>
          <SearchField label={t("rule.search")} testId={SEARCH} value={value.q} onSearch={(text) => { set({ ...value, q: text.trim() }); }} />
          <PickField label={t("rule.group")} value={value.groupId} options={groups} onPick={(groupId) => { set({ ...value, groupId }); }} />
          <PickField label={t("rule.state")} value={value.state} options={STATES.map((id) => ({ id, name: t(STATE_TEXT[id]) }))} onPick={(state) => { set({ ...value, state }); }} />
          <PickField label={t("rule.lint")} value={value.lint} options={LINTS.map((id: Lint) => ({ id, name: t(LINT_TEXT[id]) }))} onPick={(lint) => { set({ ...value, lint }); }} />
        </>
      )}
      more={(value, set) => (
        <PickField label={t("rule.origin")} value={value.origin} options={ORIGINS.map((id) => ({ id, name: t(ORIGIN_TEXT[id]) }))} onPick={(origin) => { set({ ...value, origin }); }} />
      )}
    />
  );
}

function useChips(query: RuleQuery, groups: readonly RuleGroup[]): readonly Chip<RuleQuery>[] {
  const { t } = useTranslation();
  const chip = (id: keyof RuleQuery, label: string, value: string): Chip<RuleQuery> => ({
    id,
    label: `${label}: ${value}`,
    without: { ...query, [id]: "" },
  });
  return [
    query.q === "" ? null : chip("q", t("rule.search"), query.q),
    query.groupId === "" ? null : chip("groupId", t("rule.group"), groups.find((group) => group.id === query.groupId)?.name ?? query.groupId),
    query.state === "" ? null : chip("state", t("rule.state"), t(STATE_TEXT[query.state])),
    query.lint === "" ? null : chip("lint", t("rule.lint"), t(LINT_TEXT[query.lint])),
    query.origin === "" ? null : chip("origin", t("rule.origin"), t(ORIGIN_TEXT[query.origin])),
  ].filter((item) => item !== null);
}
