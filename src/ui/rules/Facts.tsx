import { useTranslation } from "react-i18next";

import { overridePercent, type RuleGroup, type RuleRow } from "../../domain/rules.ts";
import { Badge } from "../kit/Badge.tsx";
import { lintName } from "./Filters.tsx";

/** The group of a rule, and what is wrong with either of them. */
export function Marks({ rule, groups }: { readonly rule: RuleRow; readonly groups: readonly RuleGroup[] }) {
  const { t } = useTranslation();
  const group = groups.find((item) => item.id === rule.groupId);
  if (group === undefined && rule.lint.length === 0) {
    return null;
  }
  return (
    <span className="rule-marks">
      {group === undefined ? null : <span className="muted">{group.name}</span>}
      {group?.enabled === false ? <Badge tone="warn">{t("rule.group_off")}</Badge> : null}
      {rule.lint.map((code) => <Badge key={code} tone="warn">{lintName(t, code)}</Badge>)}
    </span>
  );
}

/**
 * How often the proposals of a rule were kept, and how often a person changed
 * them. The table has a heading for the short form, and a block has none.
 */
export function Hits({ rule, short = false }: { readonly rule: RuleRow; readonly short?: boolean }) {
  const { t } = useTranslation();
  const percent = overridePercent(rule.overridden, rule.hitsTotal);
  return (
    <span className="cell-two">
      <span>
        {short ? <span aria-hidden="true">{t("rule.hits_short", { recent: rule.hits30, total: rule.hitsTotal })}</span> : null}
        <span className={short ? "sr-only" : undefined}>{t("rule.hits_long", { recent: rule.hits30, total: rule.hitsTotal })}</span>
      </span>
      <span>{percent === null || rule.overridden === 0 ? "" : t("rule.overridden", { percent })}</span>
    </span>
  );
}
