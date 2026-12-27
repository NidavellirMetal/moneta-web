import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Subcategory } from "../api/nextContract.ts";
import { labelText, type CodedChoice, type TagChoice, type TxnCatalog } from "../domain/txnRead.ts";
import { Field } from "./kit/Field.tsx";
import { Icon } from "./kit/Icon.tsx";
import { useLocale } from "./kit/useLocale.ts";
import { offered } from "./txn/labels.ts";

/** What a part is for. The labels are ids or codes, as `by` says. */
export interface PartLabel {
  readonly scope: string;
  readonly category: string;
  readonly subcategory: string | null;
  readonly beneficiaryId: string | null;
  readonly tags: readonly string[];
}

/** One label that changed. */
export type LabelChange = {
  readonly [Name in keyof PartLabel]: { readonly name: Name; readonly value: PartLabel[Name] };
}[keyof PartLabel];

/** Scope, category, and subcategory, and under "More" the person and the tags. */
export function PartFields({ by, value, catalog, subcategories, onChange, children }: {
  readonly by: "id" | "code";
  readonly value: PartLabel;
  readonly catalog: TxnCatalog;
  readonly subcategories: readonly Subcategory[];
  readonly onChange: (change: LabelChange) => void;
  /** More fields under "More". */
  readonly children?: ReactNode;
}) {
  const { t } = useTranslation();
  const category = catalog.categories.find((row) => row[by] === value.category);
  const [open] = useState(value.beneficiaryId !== null || value.tags.length > 0);
  return (
    <>
      <LabelField label={t("txn.scope")} by={by} choices={catalog.scopes} value={value.scope} onChange={(scope) => { onChange({ name: "scope", value: scope }); }} />
      <LabelField label={t("txn.category")} by={by} choices={catalog.categories} value={value.category} onChange={(next) => { onChange({ name: "category", value: next }); }} />
      <LabelField
        label={t("txn.subcategory")}
        by={by}
        empty={t("txn.no_subcategory")}
        choices={subcategories.filter((row) => row.categoryId === category?.id)}
        value={value.subcategory ?? ""}
        onChange={(next) => { onChange({ name: "subcategory", value: next === "" ? null : next }); }}
      />
      <details className="part-more" open={open}>
        <summary>{t("txn.more")}</summary>
        <Field label={t("txn.beneficiary")}>
          {(control) => (
            <select {...control} value={value.beneficiaryId ?? ""} onChange={(event) => { onChange({ name: "beneficiaryId", value: event.target.value === "" ? null : event.target.value }); }}>
              <option value="">{t("txn.no_person")}</option>
              {(catalog.members ?? []).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          )}
        </Field>
        <TagPicker tags={catalog.tags} value={value.tags} onChange={(tags) => { onChange({ name: "tags", value: tags }); }} />
        {children}
      </details>
    </>
  );
}

/** One label with its choices. A label that is not offered any more stays while the part has it. */
export function LabelField({ label, by = "id", choices, value, empty, onChange }: {
  readonly label: string;
  readonly by?: "id" | "code";
  readonly choices: readonly CodedChoice[];
  readonly value: string;
  /** The text for no label, when a part can go without one. */
  readonly empty?: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const options = offered(choices, value, by);
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => { onChange(event.target.value); }}>
          <option value="">{empty ?? t("txn.choose")}</option>
          {options.map((choice) => <option key={choice.id} value={choice[by]}>{labelText(choice.label, locale)}</option>)}
          {value === "" || options.some((choice) => choice[by] === value) ? null : <option value={value}>{value}</option>}
        </select>
      )}
    </Field>
  );
}

/** The most tags that the engine takes for one part. */
const MOST_TAGS = 20;

/** The tags as chips that can be removed, and a list with the others. */
export function TagPicker({ tags, value, onChange }: {
  readonly tags: readonly TagChoice[];
  readonly value: readonly string[];
  readonly onChange: (tags: readonly string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="tag-picker">
      <Field label={t("txn.tags")}>
        {(control) => (
          <select {...control} value="" disabled={value.length >= MOST_TAGS} onChange={(event) => { onChange([...value, event.target.value]); }}>
            <option value="">{t("txn.tag_add")}</option>
            {tags.filter((tag) => !value.includes(tag.name)).map((tag) => <option key={tag.id} value={tag.name}>{tag.name}</option>)}
          </select>
        )}
      </Field>
      {value.length === 0 ? null : (
        <ul className="chips">
          {value.map((name) => (
            <li key={name}>
              <button type="button" className="chip" aria-label={t("txn.tag_remove", { name })} onClick={() => { onChange(value.filter((item) => item !== name)); }}>
                {name}
                <Icon name="remove" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
