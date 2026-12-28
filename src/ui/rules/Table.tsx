import { useTranslation } from "react-i18next";

import type { RuleRow } from "../../domain/rules.ts";
import { DataTable } from "../kit/DataTable.tsx";
import type { Column } from "../kit/look.ts";
import { useLocale } from "../kit/useLocale.ts";
import { Hits, Marks } from "./Facts.tsx";
import { ruleHrefOf, type RulesShown } from "./look.ts";
import { EnabledSwitch, RowMenu } from "./RowMenu.tsx";
import { capital } from "./sentences.ts";

const TABLE = "rules-table";

/** The rules on a wide page. The number is the place in the order, so it needs the whole list. */
export function Table({ rows, groups, sentences, selection, acts }: RulesShown) {
  const { t } = useTranslation();
  const locale = useLocale();
  const place = new Map(rows.map((rule, index) => [rule.id, index + 1]));
  const columns: readonly Column<RuleRow>[] = [
    ...(acts.able ? [{ id: "place", header: t("rule.place"), align: "end" as const, cell: (rule: RuleRow) => place.get(rule.id) }] : []),
    { id: "name", header: t("rule.name"), main: true, cell: (rule) => <span className="rule-text">{rule.name}</span> },
    {
      id: "when",
      header: t("rule.when"),
      cell: (rule) => (
        <>
          <span className="rule-text">{capital(sentences.when(rule.match), locale)}</span>
          <Marks rule={rule} groups={groups} />
        </>
      ),
    },
    { id: "does", header: t("rule.does"), cell: (rule) => <span className="rule-text">{sentences.does(rule.action)}</span> },
    { id: "hits", header: t("rule.hits"), align: "end", cell: (rule) => <Hits rule={rule} short /> },
    { id: "enabled", header: t("rule.enabled"), cell: (rule) => <EnabledSwitch rule={rule} acts={acts} /> },
    { id: "menu", header: t("rule.actions"), cell: (rule) => <RowMenu rule={rule} acts={acts} /> },
  ];
  return (
    <div className="rules-table">
      <DataTable
        caption={t("rule.caption")}
        testId={TABLE}
        columns={columns}
        rows={rows}
        rowId={(rule) => rule.id}
        rowHref={ruleHrefOf}
        onNavigate={acts.onNavigate}
        selection={rows.every((rule) => rule.archived) ? undefined : selection}
      />
    </div>
  );
}
