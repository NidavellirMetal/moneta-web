import { useTranslation } from "react-i18next";

import type { RuleRow } from "../../domain/rules.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Menu } from "../kit/Menu.tsx";
import { Switch } from "../kit/Switch.tsx";
import { ruleHrefOf, type RowActs } from "./look.ts";

const KEY = { up: "Alt+ArrowUp", down: "Alt+ArrowDown" } as const;

/** Every action of one rule. "Subir" and "Descer" keep the panel open, because a rule often moves many places. */
export function RowMenu({ rule, acts }: { readonly rule: RuleRow; readonly acts: RowActs }) {
  const { t } = useTranslation();
  const href = ruleHrefOf(rule);
  return (
    <Menu label={t("rule.menu", { name: rule.name })} testId={`rule-menu-${rule.id}`}>
      {(then) => (
        <>
          <ButtonLink variant="quiet" href={href} onNavigate={acts.onNavigate}>{t("rule.edit")}</ButtonLink>
          <ButtonLink variant="quiet" href={`${href}/history`} onNavigate={acts.onNavigate}>{t("bench.history")}</ButtonLink>
          {rule.archived
            ? <Button variant="quiet" onClick={then(() => { acts.restore(rule); })}>{t("rule.restore")}</Button>
            : <Active rule={rule} acts={acts} then={then} />}
        </>
      )}
    </Menu>
  );
}

function Active({ rule, acts, then }: {
  readonly rule: RuleRow;
  readonly acts: RowActs;
  readonly then: (act: () => void) => () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Button variant="quiet" onClick={then(() => { acts.duplicate(rule); })}>{t("rule.duplicate")}</Button>
      <Button variant="quiet" onClick={then(() => { acts.apply(rule); })}>{t("rule.apply")}</Button>
      {acts.able ? (
        <>
          <Button variant="quiet" aria-keyshortcuts={KEY.up} onClick={() => { acts.move(rule, -1); }}>{t("rule.up")}</Button>
          <Button variant="quiet" aria-keyshortcuts={KEY.down} onClick={() => { acts.move(rule, 1); }}>{t("rule.down")}</Button>
        </>
      ) : <p>{t("rule.locked")}</p>}
      <Button variant="quiet" onClick={then(() => { acts.archive(rule); })}>{t("rule.archive")}</Button>
    </>
  );
}

/** The switch of a rule. An archived rule has none, because it does not run. */
export function EnabledSwitch({ rule, acts }: { readonly rule: RuleRow; readonly acts: RowActs }) {
  const { t } = useTranslation();
  if (rule.archived) {
    return <span>{t("rule.state_archived")}</span>;
  }
  return (
    <Switch
      label={t("rule.enabled_of", { name: rule.name })}
      testId={`rule-enabled-${rule.id}`}
      on={rule.enabled}
      busy={acts.writing === rule.id}
      onChange={(on) => { acts.setEnabled(rule, on); }}
    />
  );
}
