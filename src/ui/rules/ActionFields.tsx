import { useTranslation } from "react-i18next";

import type { NameActions, RuleCatalog } from "../../api/ruleCatalog.ts";
import type { Action, ActionEvent } from "../../domain/ruleAction.ts";
import { LabelField, TagPicker } from "../PartFields.tsx";
import { PickField } from "../PickField.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useSubcategories } from "../useSubcategories.ts";

const KIND = "editor-action";
const TEMPLATE = "editor-template";
const PERSON = "editor-person";

/** What the rule does with a line that it matches. */
export function ActionFields({ action, catalog, names, onChange }: {
  readonly action: Action;
  readonly catalog: RuleCatalog;
  readonly names: Pick<NameActions, "subcategories">;
  readonly onChange: (event: ActionEvent) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <ToggleGroup
        label={t("rule.does")}
        testId={KIND}
        value={action.type}
        items={[
          { id: "classify", label: t("rule.classify") },
          { id: "tag", label: t("rule.tag_action") },
          { id: "split", label: t("rule.split") },
        ]}
        onChange={(next) => { onChange({ type: "action", action: next }); }}
      />
      {action.type === "split" ? (
        <PickField
          label={t("rule.template")}
          testId={TEMPLATE}
          empty={t("txn.choose")}
          value={action.templateId}
          options={catalog.templates}
          onPick={(value) => { onChange({ type: "template", value }); }}
        />
      ) : <Labels action={action} catalog={catalog} names={names} onChange={onChange} />}
    </>
  );
}

function Labels({ action, catalog, names, onChange }: {
  readonly action: Exclude<Action, { readonly type: "split" }>;
  readonly catalog: RuleCatalog;
  readonly names: Pick<NameActions, "subcategories">;
  readonly onChange: (event: ActionEvent) => void;
}) {
  const { t } = useTranslation();
  const owner = action.type === "classify" ? catalog.categories.find((row) => row.code === action.category)?.id ?? "" : "";
  const subcategories = useSubcategories(names, [owner]).rows.filter((row) => row.categoryId === owner);
  const members = catalog.members ?? [];
  return (
    <div className="editor-fields">
      {action.type === "tag" ? null : (
        <>
          <LabelField label={t("txn.category")} by="code" choices={catalog.categories} value={action.category} onChange={(category) => { onChange({ type: "labels", labels: { category } }); }} />
          <LabelField
            label={t("txn.subcategory")}
            by="code"
            empty={t("txn.no_subcategory")}
            choices={subcategories}
            value={action.subcategory ?? ""}
            onChange={(code) => { onChange({ type: "labels", labels: { subcategory: code === "" ? null : code } }); }}
          />
          <LabelField label={t("txn.scope")} by="code" empty={t("rule.account_scope")} choices={catalog.scopes} value={action.scope} onChange={(scope) => { onChange({ type: "labels", labels: { scope } }); }} />
          <PickField
            label={t("txn.beneficiary")}
            testId={PERSON}
            empty={t("txn.no_person")}
            value={action.beneficiaryId ?? ""}
            options={members}
            onPick={(id) => { onChange({ type: "labels", labels: { beneficiaryId: id === "" ? null : id } }); }}
          />
        </>
      )}
      <TagPicker tags={catalog.tags} value={action.tags} onChange={(tags) => { onChange({ type: "labels", labels: { tags } }); }} />
    </div>
  );
}
