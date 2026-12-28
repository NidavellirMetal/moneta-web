import { useTranslation } from "react-i18next";

import type { RuleRow } from "../../domain/rules.ts";
import { openLink } from "../kit/links.ts";
import { Hits, Marks } from "./Facts.tsx";
import { ruleHrefOf, type RulesShown } from "./look.ts";
import { EnabledSwitch, RowMenu } from "./RowMenu.tsx";

const CARDS = "rules-cards";

/** One block for each rule on a phone, with the same actions as the table. */
export function Cards({ rows, groups, sentences, acts }: RulesShown) {
  const { t } = useTranslation();
  return (
    <ol className="rule-cards" aria-label={t("rule.caption")} data-testid={CARDS}>
      {rows.map((rule) => <CardOf key={rule.id} rule={rule} groups={groups} sentences={sentences} acts={acts} />)}
    </ol>
  );
}

function CardOf({ rule, groups, sentences, acts }: Omit<RulesShown, "rows" | "selection"> & { readonly rule: RuleRow }) {
  const { t } = useTranslation();
  const does = sentences.does(rule.action);
  return (
    <li className="rule-card" data-row={rule.id}>
      <div className="rule-card-head">
        <a href={ruleHrefOf(rule)} onClick={openLink(acts.onNavigate)}>{rule.name}</a>
        <EnabledSwitch rule={rule} acts={acts} />
        <RowMenu rule={rule} acts={acts} />
      </div>
      <p>{t("rule.when_text", { text: sentences.when(rule.match) })}</p>
      <p><span aria-hidden="true">→ </span>{does}</p>
      <div className="rule-card-foot">
        <Marks rule={rule} groups={groups} />
        <Hits rule={rule} />
      </div>
    </li>
  );
}
