import { useState } from "react";
import { useTranslation } from "react-i18next";

import { formatMinor, parseMinor, type Locale } from "../../domain/format.ts";
import type { DraftEvent } from "../../domain/ruleDraft.ts";
import { pointerOf } from "../../domain/ruleDoc.ts";
import { canAdd, canNegate, canWrap, FIELDS, opsFor, type Field as RuleField, type Group, type Leaf, type Node, type TreeEvent } from "../../domain/ruleTree.ts";
import { Button } from "../kit/Button.tsx";
import { Field, MoneyField } from "../kit/Field.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { PickField } from "../PickField.tsx";
import { FIELD_TEXT, OP_TEXT, SIGN_TEXT, SIGNS } from "./sentences.ts";

const PREFIX = "editor";
const LONGEST = 200;

const MODES = ["all", "any"] as const;

const MODE_TEXT = { all: "rule.all", any: "rule.one" } as const;

export interface TreeProps {
  readonly root: Group;
  /** The pointers that the engine refused. */
  readonly issues: readonly string[];
  readonly onChange: (event: DraftEvent) => void;
  /** Ask the engine about an expression, because only it can read one. */
  readonly onCheck: () => void;
}

/** The conditions of the rule, with a group inside a group where the person made one. */
export function Conditions(props: TreeProps) {
  return <GroupBox node={props.root} {...props} />;
}

function NodeBox({ node, ...props }: TreeProps & { readonly node: Node }) {
  return node.kind === "group" ? <GroupBox node={node} {...props} /> : <LeafBox node={node} {...props} />;
}

function GroupBox({ node, ...props }: TreeProps & { readonly node: Group }) {
  const { t } = useTranslation();
  const { root, onChange } = props;
  return (
    <fieldset className="rule-group" data-testid={`${PREFIX}-group-${node.id}`}>
      <legend>{t(node.negated ? "rule.group_not" : "rule.group_when")}</legend>
      <ToggleGroup label={t("rule.mode")} items={MODES.map((id) => ({ id, label: t(MODE_TEXT[id]) }))} value={node.mode} onChange={(mode) => { onChange({ type: "mode", id: node.id, mode }); }} />
      {node.children.map((child) => <NodeBox key={child.id} node={child} {...props} />)}
      <div className="actions">
        <Button variant="quiet" blocked={canAdd(root, node.id) ? null : t("rule.full")} onClick={() => { onChange({ type: "add", parentId: node.id, id: freshId() }); }}>{t("rule.add")}</Button>
        <NotButton node={node} root={root} onChange={onChange} />
      </div>
    </fieldset>
  );
}

/** Turn a condition or a group around. The button is there only when the engine still takes the result. */
function NotButton({ node, root, onChange }: { readonly node: Node; readonly root: Group; readonly onChange: (event: TreeEvent) => void }) {
  const { t } = useTranslation();
  if (!node.negated && !canNegate(root, node.id)) {
    return null;
  }
  return <Button variant="quiet" aria-pressed={node.negated} onClick={() => { onChange({ type: "negate", id: node.id }); }}>{t("rule.negate")}</Button>;
}

function LeafBox({ node, root, issues, onChange, onCheck }: TreeProps & { readonly node: Leaf }) {
  const { t } = useTranslation();
  const refused = isRefused(root, node.id, issues);
  const change = (part: { readonly field?: RuleField; readonly op?: string; readonly value?: string }) => { onChange({ type: "leaf", id: node.id, ...part }); };
  return (
    <div className="rule-leaf" role="group" aria-label={t(node.negated ? "rule.condition_not" : "rule.condition")} data-testid={`${PREFIX}-leaf-${node.id}`}>
      <Comparison node={node} onChange={change} />
      <Value key={`${node.field} ${String(node.op === "between")}`} node={node} error={refused ? t(node.op === "regex" ? "rule.bad_regex" : "rule.bad_value") : null} onValue={(value) => { change({ value }); }} onCheck={onCheck} />
      <LeafButtons node={node} root={root} onChange={onChange} />
    </div>
  );
}

/** The engine names a place in the condition, or something inside that place. */
function isRefused(root: Group, id: string, issues: readonly string[]): boolean {
  const pointer = pointerOf(root, id);
  return pointer !== null && issues.some((issue) => issue === pointer || issue.startsWith(`${pointer}/`));
}

/** The field and the comparison. A sign has only one comparison. */
function Comparison({ node, onChange }: { readonly node: Leaf; readonly onChange: (part: { readonly field?: RuleField; readonly op?: string }) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t("rule.field")}>
        {(control) => (
          <select {...control} value={node.field} onChange={(event) => { onChange({ field: fieldOf(event.target.value) }); }}>
            {FIELDS.map((field) => <option key={field} value={field}>{t(FIELD_TEXT[field])}</option>)}
          </select>
        )}
      </Field>
      {node.field === "sign" ? null : (
        <Field label={t("rule.op")}>
          {(control) => (
            <select {...control} value={node.op} onChange={(event) => { onChange({ op: event.target.value }); }}>
              {opsFor(node.field).map((op) => <option key={op} value={op}>{t(OP_TEXT[op])}</option>)}
            </select>
          )}
        </Field>
      )}
    </>
  );
}

function LeafButtons({ node, root, onChange }: { readonly node: Leaf; readonly root: Group; readonly onChange: (event: TreeEvent) => void }) {
  const { t } = useTranslation();
  const only = root.children.length === 1 && root.children[0]?.id === node.id;
  return (
    <div className="actions">
      <NotButton node={node} root={root} onChange={onChange} />
      {canWrap(root, node.id) ? <Button variant="quiet" onClick={() => { onChange({ type: "wrap", id: node.id, groupId: freshId() }); }}>{t("rule.nest")}</Button> : null}
      {only ? null : <Button variant="quiet" onClick={() => { onChange({ type: "remove", id: node.id }); }}>{t("rule.remove")}</Button>}
    </div>
  );
}

function Value({ node, error, onValue, onCheck }: {
  readonly node: Leaf;
  readonly error: string | null;
  readonly onValue: (value: string) => void;
  readonly onCheck: () => void;
}) {
  const { t } = useTranslation();
  if (node.field === "amount") {
    return <Amounts node={node} onValue={onValue} />;
  }
  if (node.field === "sign") {
    return (
      <PickField label={t("rule.value")} value={node.value} options={SIGNS.map((id) => ({ id, name: t(SIGN_TEXT[id]) }))} empty={t("txn.choose")} onPick={onValue} />
    );
  }
  return (
    <Field label={t("rule.value")} help={node.op === "regex" ? t("rule.regex_help") : undefined} error={error}>
      {(control) => (
        <input
          {...control}
          autoComplete="off"
          maxLength={LONGEST}
          data-testid={`${PREFIX}-value-${node.id}`}
          value={node.value}
          onChange={(event) => { onValue(event.target.value); }}
          onBlur={() => {
            if (node.op === "regex") {
              onCheck();
            }
          }}
        />
      )}
    </Field>
  );
}

/** The draft has minor units, and the person writes euros. The text stays as they wrote it. */
function Amounts({ node, onValue }: { readonly node: Leaf; readonly onValue: (value: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [texts, setTexts] = useState(() => node.value.split(",").map((minor) => minorText(minor, locale)));
  const [low = "", high = ""] = texts;
  const change = (next: readonly string[]) => {
    setTexts([...next]);
    onValue(next.map((text) => minorOf(text, locale)).join(","));
  };
  if (node.op !== "between") {
    return <MoneyField label={t("rule.value")} help={t("rule.amount_help")} testId={`${PREFIX}-value-${node.id}`} text={low} onText={(text) => { change([text]); }} />;
  }
  const backwards = Number(minorOf(low, locale)) > Number(minorOf(high, locale)) && high !== "";
  return (
    <>
      <MoneyField label={t("rule.low")} help={t("rule.amount_help")} text={low} onText={(text) => { change([text, high]); }} />
      <MoneyField label={t("rule.high")} text={high} error={backwards ? t("rule.backwards") : null} onText={(text) => { change([low, text]); }} />
    </>
  );
}

function minorText(minor: string, locale: Locale): string {
  return minor === "" ? "" : formatMinor(Number(minor), locale);
}

/** The minor units without a sign, because a rule compares the size of an amount. An empty text is not an amount. */
function minorOf(text: string, locale: Locale): string {
  const parsed = parseMinor(text, locale);
  return parsed.ok ? String(Math.abs(parsed.minor)) : "";
}

function fieldOf(value: string): RuleField {
  return FIELDS.find((field) => field === value) ?? "description";
}

let sequence = 0;

/** An id that no stored node has, because those begin with the root. */
function freshId(): string {
  sequence += 1;
  return `new-${String(sequence)}`;
}
