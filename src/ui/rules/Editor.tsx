import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { preventThen } from "../../app/actions.ts";
import { isFailure, unreadable, type Failure } from "../../api/outcome.ts";
import type { RuleCatalog } from "../../api/ruleCatalog.ts";
import type { EditorActions, RuleSave } from "../../api/ruleEditor.ts";
import { actionOf } from "../../domain/ruleAction.ts";
import { blankDraft, draftFromProposal, draftFromRule, draftMatch, reduceDraft, type Draft, type DraftEvent } from "../../domain/ruleDraft.ts";
import { ruleEditorId } from "../../domain/rules.ts";
import { RULE_TAB_HREF, takeProposal } from "../../domain/workbench.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Field } from "../kit/Field.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useToast } from "../kit/Toast.tsx";
import { PickField } from "../PickField.tsx";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { ActionFields } from "./ActionFields.tsx";
import { Conditions } from "./Conditions.tsx";
import { useSentences } from "./sentences.ts";
import { TestPane } from "./TestPane.tsx";

const PREFIX = "editor";
const NEW = "new";
/** The most letters that the engine takes. */
const LONGEST_NAME = 120;
const LONGEST_NOTE = 200;

interface EditorProps {
  readonly actions: EditorActions;
  readonly onNavigate: (path: string) => void;
}

/**
 * Edit one rule. Saving it does not register a line. A new rule gets its own
 * address with the first save. The form stays then, with what the person wrote
 * while the save ran. Every other address opens a form of its own.
 */
export function Editor({ path, ...props }: EditorProps & { readonly path: string }) {
  const id = ruleEditorId(path) ?? NEW;
  const [seat, setSeat] = useState<{ readonly id: string; readonly form: number; readonly made: string | null }>({ id, form: 0, made: null });
  if (seat.id !== id) {
    setSeat({ id, form: seat.made === id ? seat.form : seat.form + 1, made: null });
  }
  return <OneRule key={seat.form} {...props} id={id} onMade={(made) => { setSeat((now) => ({ ...now, made })); }} />;
}

function OneRule({ id, actions, onMade, onNavigate }: EditorProps & {
  /** The rule in the address. */
  readonly id: string;
  /** The first save gave the rule this id. */
  readonly onMade: (id: string) => void;
}) {
  const { t } = useTranslation();
  /** What the form was filled from. A rule that was made here is not read again, unless the person asks for it. */
  const [source, setSource] = useState(id);
  const loaded = useLoad(useCallback(() => openEditor(actions, source), [actions, source]));
  const what = t("rule.what_rule");
  return (
    <>
      <div className="actions">
        <ButtonLink href={RULE_TAB_HREF.list} testId={`${PREFIX}-back`} onNavigate={onNavigate}>{t("nav.rules")}</ButtonLink>
        {id === NEW ? null : <ButtonLink href={`/rules/${id}/history`} testId={`${PREFIX}-history`} onNavigate={onNavigate}>{t("bench.history")}</ButtonLink>}
      </div>
      {loaded.value === null
        ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={PREFIX} what={what} load={loaded} />
            <Form
              key={`${source}-${String(loaded.revision)}`}
              initial={loaded.value.draft}
              catalog={loaded.value.catalog}
              actions={actions}
              onMade={onMade}
              onNavigate={onNavigate}
              onReload={() => { if (source === id) { loaded.reload(); } else { setSource(id); } }}
            />
          </>
        )}
    </>
  );
}

function Form({ initial, catalog, actions, onMade, onNavigate, onReload }: {
  readonly initial: Draft;
  readonly catalog: RuleCatalog;
  readonly actions: EditorActions;
  readonly onMade: (id: string) => void;
  readonly onNavigate: (path: string) => void;
  readonly onReload: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [draft, setDraft] = useState(initial);
  const [conflict, setConflict] = useState<Draft | null>(null);
  const [issues, setIssues] = useState<readonly string[]>([]);
  const saving = useAction();
  const checking = useAction(JSON.stringify(draft.root));
  const change = (event: DraftEvent) => {
    setDraft((before) => reduceDraft(before, event));
    setIssues([]);
  };
  const match = draftMatch(draft);
  const action = actionOf(draft.action);
  const rule = match === null || action === null ? null : { match, action };
  const save = (version: number | null) => {
    if (rule === null || draft.name.trim() === "") {
      return;
    }
    const body: RuleSave = { ...bodyOf(draft), ...rule, version };
    setConflict(null);
    saving.run(
      () => draft.ruleId === null ? actions.createRule(body) : actions.saveRule(body),
      (saved) => {
        toast({ text: t("rule.saved") });
        // The person can go on typing while the save runs. Only the note that was sent goes.
        setDraft((now) => ({ ...now, note: now.note === draft.note ? "" : now.note, ruleId: saved.id, version: saved.version, priority: saved.priority ?? now.priority }));
        onMade(saved.id);
        onNavigate(`/rules/${saved.id}`);
      },
      (failure) => { setConflict(currentRule(failure)); },
    );
  };
  const check = () => {
    if (rule !== null) {
      checking.run(async () => (await actions.validateRule(rule.match, rule.action)) ?? { issues: [] }, (result) => { setIssues(result.issues); });
    }
  };
  return (
    <form className="stack" data-testid={`${PREFIX}-form`} onSubmit={preventThen(() => { save(draft.version); })}>
      <p>{t("rule.prefill")}</p>
      <Summary draft={draft} catalog={catalog} names={actions} />
      <Card title={t("rule.when")}>
        {draft.stored === null
          ? <Conditions root={draft.root} issues={issues} onChange={change} onCheck={check} />
          : <p data-testid={`${PREFIX}-locked`}>{t("rule.locked_tree")}</p>}
        <Alert testId={`${PREFIX}-check-error`} failure={checking.failure} />
      </Card>
      <Card title={t("rule.does")}><ActionFields action={draft.action} catalog={catalog} names={actions} onChange={change} /></Card>
      <Details draft={draft} catalog={catalog} onChange={change} />
      <TestPane rule={rule === null ? null : { ...rule, priority: placeOf(draft) }} catalog={catalog} actions={actions} onNavigate={onNavigate} />
      <Alert testId={`${PREFIX}-error`} failure={conflict === null ? saving.failure : null} />
      <Notice
        tone="warn"
        testId={`${PREFIX}-conflict`}
        action={conflict === null ? null : (
          <>
            <Button testId={`${PREFIX}-discard`} onClick={onReload}>{t("rule.discard")}</Button>
            <Button testId={`${PREFIX}-replace`} onClick={() => { save(conflict.version); }}>{t("rule.replace")}</Button>
          </>
        )}
      >
        {conflict === null ? null : t("rule.changed")}
      </Notice>
      <div className="actions">
        <Button type="submit" variant="primary" testId={`${PREFIX}-save`} busy={saving.busy} blocked={missing(t, draft.name, match, action)}>{t("rule.save")}</Button>
        <ButtonLink href={RULE_TAB_HREF.list} testId={`${PREFIX}-cancel`} onNavigate={onNavigate}>{t("kit.cancel")}</ButtonLink>
      </div>
    </form>
  );
}

type Missing = "rule.need_name" | "rule.need_condition" | "rule.need_action";

/** What the form still needs before it can be saved. */
function missing(t: (key: Missing) => string, name: string, match: unknown, action: unknown): string | null {
  if (match === null) {
    return t("rule.need_condition");
  }
  if (action === null) {
    return t("rule.need_action");
  }
  return name.trim() === "" ? t("rule.need_name") : null;
}

/** The rule in words, as far as it is written. */
function Summary({ draft, catalog, names }: { readonly draft: Draft; readonly catalog: RuleCatalog; readonly names: EditorActions }) {
  const { t } = useTranslation();
  const match = draftMatch(draft);
  const action = actionOf(draft.action);
  const sentences = useSentences(names, catalog, [action]);
  return (
    <p className="lead" data-testid={`${PREFIX}-summary`}>
      {match === null ? t("rule.need_condition") : t("rule.when_text", { text: sentences.when(match) })}
      {action === null ? null : <> <span aria-hidden="true">→</span> {sentences.does(action)}</>}
    </p>
  );
}

function Details({ draft, catalog, onChange }: { readonly draft: Draft; readonly catalog: RuleCatalog; readonly onChange: (event: DraftEvent) => void }) {
  const { t } = useTranslation();
  return (
    <Card title={t("rule.details")}>
      <div className="editor-fields">
        <Field label={t("rule.name")}>
          {(control) => <input {...control} autoComplete="off" maxLength={LONGEST_NAME} data-testid={`${PREFIX}-name`} value={draft.name} onChange={(event) => { onChange({ type: "text", field: "name", value: event.target.value }); }} />}
        </Field>
        <Field label={t("rule.description")}>
          {(control) => <input {...control} autoComplete="off" data-testid={`${PREFIX}-description`} value={draft.description} onChange={(event) => { onChange({ type: "text", field: "description", value: event.target.value }); }} />}
        </Field>
        <PickField label={t("rule.group")} testId={`${PREFIX}-group`} value={draft.groupId} options={catalog.groups} empty={t("rule.ungrouped")} onPick={(value) => { onChange({ type: "text", field: "groupId", value }); }} />
        <Field label={t("rule.note")} help={t("rule.note_help")}>
          {(control) => <input {...control} autoComplete="off" maxLength={LONGEST_NOTE} data-testid={`${PREFIX}-note`} value={draft.note} onChange={(event) => { onChange({ type: "text", field: "note", value: event.target.value }); }} />}
        </Field>
      </div>
      <label>
        <input type="checkbox" data-testid={`${PREFIX}-enabled`} checked={draft.enabled} onChange={(event) => { onChange({ type: "enabled", value: event.target.checked }); }} />
        <span>{t("rule.enabled")}</span>
      </label>
    </Card>
  );
}

/**
 * The place to test the rule in. The engine keeps the stored rule in the
 * test, so the draft goes right before it. After it, the stored rule would
 * decide every line first and the test would show no change.
 */
function placeOf(draft: Draft): number | null {
  return draft.priority === null ? null : draft.priority - 1;
}

async function openEditor(actions: EditorActions, id: string): Promise<{ readonly catalog: RuleCatalog; readonly draft: Draft } | Failure> {
  const catalog = await actions.catalog();
  if (isFailure(catalog)) {
    return catalog;
  }
  if (id === NEW) {
    return { catalog, draft: draftFromProposal(takeProposal()) ?? blankDraft() };
  }
  const loaded = await actions.loadRule(id);
  if (isFailure(loaded)) {
    return loaded;
  }
  const draft = draftFromRule(loaded.rule);
  return draft === null ? unreadable() : { catalog, draft };
}

/** The rule that a version conflict carries, or null for any other refusal. */
function currentRule(failure: Failure): Draft | null {
  const { body, code } = failure;
  return code === "rule_version_conflict" && typeof body === "object" && body !== null && "rule" in body ? draftFromRule(body.rule) : null;
}

function bodyOf(draft: Draft): Omit<RuleSave, "match" | "action" | "version"> {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    groupId: draft.groupId,
    enabled: draft.enabled,
    note: draft.note.trim(),
    ruleId: draft.ruleId,
    suggestionId: draft.suggestionId,
  };
}
