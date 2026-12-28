import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { refused, unreadable, type Failure } from "../../api/outcome.ts";
import type { BenchActions } from "../../api/workbench.ts";
import { isoDate } from "../../domain/extra.ts";
import { exportName, pointed, readDocument, type ImportPlan, type PlanStep, type RuleFile } from "../../domain/workbench.ts";
import { errorText } from "../../i18n/messages.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { DataTable } from "../kit/DataTable.tsx";
import { Field } from "../kit/Field.tsx";
import { FileDrop } from "../kit/FileDrop.tsx";
import type { Column } from "../kit/look.ts";
import { Notice } from "../kit/Notice.tsx";
import { RowList } from "../kit/RowList.tsx";
import { useMedia, WIDE } from "../kit/useMedia.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";

const EXPORT = "rules-export";
const FILE = "rules-file";
const PLAN = "rules-plan";
const PROBLEMS = "rules-plan-problems";
const APPLY = "rules-import-apply";
const DONE = "rules-import-done";
const PREVIEW = "rules-import-preview";
const ERROR = "rules-import-error";
const DOWNLOAD_ERROR = "rules-export-error";
const JSON_TYPE = "application/json";

const CONFLICTS = { skip: "bench.skip", replace: "bench.replace", rename: "bench.rename" } as const;

type Conflict = keyof typeof CONFLICTS;

const CONFLICT_IDS = Object.keys(CONFLICTS) as Conflict[];

const OPS = { create: "bench.op_create", skip: "bench.op_skip", replace: "bench.op_replace", rename: "bench.op_rename" } as const;

const KINDS = { groups: "rule.group", rules: "bench.kind_rule", templates: "bench.kind_template", aliases: "bench.kind_alias" } as const;

const PARTS = { groups: "rule.group", rules: "bench.kind_rule", split_templates: "bench.kind_template", merchant_aliases: "bench.kind_alias" } as const;

/** A copy of the rules in a file, and the rules of a file here. */
export function Exchange({ actions }: { readonly actions: BenchActions }) {
  return (
    <div className="stack">
      <Export actions={actions} />
      <Import actions={actions} />
    </div>
  );
}

function Export({ actions }: { readonly actions: Pick<BenchActions, "exportRules"> }) {
  const { t } = useTranslation();
  const working = useAction();
  const [name, setName] = useState<string | null>(null);
  const download = () => {
    working.run(actions.exportRules, (file) => {
      const chosen = exportName(isoDate(new Date()));
      setName(chosen);
      offer(JSON.stringify(file), chosen);
    });
  };
  return (
    <Card title={t("bench.export")}>
      <p>{t("bench.warning")}</p>
      <div className="actions"><Button testId={EXPORT} busy={working.busy} onClick={download}>{t("bench.download")}</Button></div>
      <Notice tone="ok">{name === null ? null : t("bench.downloaded", { name })}</Notice>
      <Alert testId={DOWNLOAD_ERROR} failure={working.failure} />
    </Card>
  );
}

interface Chosen {
  readonly name: string;
  readonly file: RuleFile;
}

function Import({ actions }: { readonly actions: Pick<BenchActions, "importRules"> }) {
  const { t } = useTranslation();
  const [conflict, setConflict] = useState<Conflict>("skip");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [done, setDone] = useState<ImportPlan | null>(null);
  const reading = useAction();
  const choose = (files: readonly File[]) => {
    const [file] = files;
    setChosen(null);
    setDone(null);
    if (file !== undefined) {
      reading.run(async () => fileOf(file.name, await file.text().catch(() => "")), setChosen);
    }
  };
  const finish = (plan: ImportPlan) => {
    setDone(plan);
    // The file is in, so a second press must not bring it in again.
    setChosen(null);
  };
  return (
    <Card title={t("bench.import")}>
      <p>{t("bench.import_text")}</p>
      <FileDrop
        prompt={t("bench.upload")}
        help={t("bench.upload_help")}
        accept={`${JSON_TYPE},.json`}
        chosen={chosen === null ? null : { name: chosen.name, size: t("bench.file_rules", { count: chosen.file.rules.length }) }}
        error={reading.failure === null ? null : t("bench.file_bad")}
        testId={FILE}
        onFiles={choose}
        onRemove={() => { setChosen(null); }}
      />
      <ConflictField value={conflict} onChange={setConflict} />
      {chosen === null ? null : <Planned file={chosen.file} conflict={conflict} actions={actions} onDone={finish} />}
      <Notice tone="ok" testId={DONE}>{done === null ? null : t("bench.imported", sums(done))}</Notice>
    </Card>
  );
}

/** What to do with a name that is taken. */
function ConflictField({ value, onChange }: { readonly value: Conflict; readonly onChange: (value: Conflict) => void }) {
  const { t } = useTranslation();
  return (
    <Field label={t("bench.name_conflict")}>
      {(control) => (
        <select {...control} value={value} onChange={(event) => { onChange(CONFLICT_IDS.find((id) => id === event.target.value) ?? "skip"); }}>
          {CONFLICT_IDS.map((id) => <option key={id} value={id}>{t(CONFLICTS[id])}</option>)}
        </select>
      )}
    </Field>
  );
}

/** What the file would change, and the button that applies it. Another choice asks the engine again. */
function Planned({ file, conflict, actions, onDone }: {
  readonly file: RuleFile;
  readonly conflict: Conflict;
  readonly actions: Pick<BenchActions, "importRules">;
  readonly onDone: (plan: ImportPlan) => void;
}) {
  const { t } = useTranslation();
  const applying = useAction(conflict);
  const preview = useLoad(useCallback(() => actions.importRules("preview", conflict, file), [actions, conflict, file]));
  const plan = preview.value;
  return (
    <>
      <Alert testId={PREVIEW} failure={preview.failure} onRetry={preview.reload} />
      {plan === null ? null : (
        <>
          <Problems plan={plan} file={file} />
          <Plan plan={plan} />
          <div className="actions">
            <Button
              testId={APPLY}
              variant="primary"
              busy={applying.busy}
              blocked={plan.errors.length > 0 ? t("bench.plan_blocked") : null}
              onClick={() => { applying.run(() => actions.importRules("apply", conflict, file), onDone); }}
            >
              {t("bench.apply")}
            </Button>
          </div>
        </>
      )}
      <Alert testId={ERROR} failure={applying.failure} />
    </>
  );
}

function Problems({ plan, file }: { readonly plan: ImportPlan; readonly file: RuleFile }) {
  const { t, i18n } = useTranslation();
  if (plan.errors.length === 0) {
    return null;
  }
  const where = (pointer: string) => {
    const found = pointed(file, pointer);
    return found === null ? pointer : `${t(PARTS[found.part])} ${t("rule.quoted", { text: found.name })}`;
  };
  return (
    <div role="group" aria-label={t("bench.plan_problems")} data-testid={PROBLEMS}>
      <p><strong>{t("bench.plan_problems")}</strong></p>
      <ul className="bullets">
        {plan.errors.map((error) => <li key={`${error.pointer} ${error.code}`}>{`${where(error.pointer)}: ${errorText(i18n, refused(422, error.code))}`}</li>)}
      </ul>
    </div>
  );
}

interface PlanRow extends PlanStep {
  readonly id: string;
  readonly kind: keyof typeof KINDS;
}

function Plan({ plan }: { readonly plan: ImportPlan }) {
  const { t } = useTranslation();
  const wide = useMedia(WIDE);
  const rows: readonly PlanRow[] = (["groups", "rules", "templates", "aliases"] as const)
    .flatMap((kind) => plan[kind].map((step, index) => ({ ...step, kind, id: `${kind}-${String(index)}` })));
  const op = (value: string) => isOp(value) ? t(OPS[value]) : value;
  const named = (row: PlanRow) => row.name === row.source || row.source === "" ? row.name : t("bench.renamed", { name: row.name, source: row.source });
  const columns: readonly Column<PlanRow>[] = [
    { id: "name", header: t("rule.name"), main: true, cell: (row) => <span className="rule-text">{named(row)}</span> },
    { id: "kind", header: t("bench.kind"), cell: (row) => t(KINDS[row.kind]) },
    { id: "op", header: t("bench.op"), cell: (row) => op(row.op) },
  ];
  if (rows.length === 0) {
    return <p>{t("bench.plan_empty")}</p>;
  }
  const shared = { rows, rowId: (row: PlanRow) => row.id, testId: PLAN };
  return wide
    ? <DataTable {...shared} caption={t("bench.plan")} titled columns={columns} />
    : <RowList {...shared} label={t("bench.plan")} face={(row) => ({ title: named(row), end: op(row.op), detail: t(KINDS[row.kind]) })} />;
}

function isOp(value: string): value is keyof typeof OPS {
  return Object.hasOwn(OPS, value);
}

/** How many entries the import made, changed, and left out. */
function sums(plan: ImportPlan): { readonly created: number; readonly replaced: number; readonly skipped: number } {
  const ops = [...plan.groups, ...plan.rules, ...plan.templates, ...plan.aliases].map((step) => step.op);
  const count = (...wanted: readonly string[]) => ops.filter((op) => wanted.includes(op)).length;
  return { created: count("create", "rename"), replaced: count("replace"), skipped: count("skip") };
}

function fileOf(name: string, text: string): Chosen | Failure {
  try {
    const file = readDocument(JSON.parse(text));
    return file === null ? unreadable() : { name, file };
  } catch {
    return unreadable();
  }
}

function offer(text: string, name: string): void {
  if (typeof URL.createObjectURL !== "function") {
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: JSON_TYPE }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
