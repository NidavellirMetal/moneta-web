import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { RulesActions } from "../../api/rules.ts";
import type { RuleGroup } from "../../domain/rules.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field } from "../kit/Field.tsx";
import { Switch } from "../kit/Switch.tsx";
import { Alert } from "../Remote.tsx";
import { useAction } from "../remote.ts";

const OPEN = "rules-groups";
const DIALOG = "rules-groups-dialog";
const NAME = "rules-group-name";
const ERROR = "rules-groups-error";
const LONGEST = 120;

/** Groups put rules together and turn them on or off at once. They do not change the order. */
export function Groups({ groups, actions, onChanged }: {
  readonly groups: readonly RuleGroup[];
  readonly actions: Pick<RulesActions, "createGroup" | "setGroupEnabled">;
  readonly onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const writing = useAction();
  const typed = name.trim();
  const turn = (group: RuleGroup, on: boolean) => {
    setTarget(group.id);
    writing.run(async () => (await actions.setGroupEnabled(group.id, on)) ?? { done: true }, onChanged);
  };
  const create = () => {
    if (typed !== "") {
      setTarget("");
      writing.run(async () => (await actions.createGroup(typed)) ?? { done: true }, () => {
        setName((now) => now === name ? "" : now);
        onChanged();
      });
    }
  };
  return (
    <>
      <Button testId={OPEN} onClick={() => { setOpen(true); }}>{t("rule.groups")}</Button>
      {open ? (
        <Dialog
          title={t("rule.groups")}
          description={t("rule.groups_text")}
          cancel={t("kit.close")}
          testId={DIALOG}
          dirty={typed !== ""}
          busy={writing.busy}
          onClose={() => { setOpen(false); setName(""); }}
          onSubmit={create}
          actions={<Button type="submit" busy={writing.busy && target === ""} blocked={typed === "" ? t("rule.group_name_first") : null}>{t("rule.group_create")}</Button>}
        >
          {groups.length === 0 ? <p>{t("rule.no_groups")}</p> : (
            <ul className="switch-list">
              {groups.map((group) => (
                <li key={group.id}>
                  <span>{group.name}</span>
                  <Switch
                    label={t("rule.enabled_of", { name: group.name })}
                    on={group.enabled}
                    busy={writing.busy && target === group.id}
                    onChange={(on) => { turn(group, on); }}
                  />
                </li>
              ))}
            </ul>
          )}
          <Field label={t("rule.group_new")}>
            {(control) => <input {...control} data-testid={NAME} maxLength={LONGEST} value={name} onChange={(event) => { setName(event.target.value); }} />}
          </Field>
          <Alert testId={ERROR} failure={writing.failure} />
        </Dialog>
      ) : null}
    </>
  );
}
