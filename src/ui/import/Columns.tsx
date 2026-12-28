import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions, ProfileDraft } from "../../api/imports.ts";
import { preventThen } from "../../app/actions.ts";
import { fits, guessOptions, recut, sampleTable } from "../../domain/csvGuess.ts";
import { CSV_PARSER, emptyOptions, missingField, profileCode, sentOptions, type CsvOptions } from "../../domain/csvOptions.ts";
import { columnChoices } from "../../domain/csvPreview.ts";
import type { ImportCatalog, Profile } from "../../domain/importRead.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Field } from "../kit/Field.tsx";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Waiting } from "../Remote.tsx";
import { ColumnFields, CutFields, FormatFields, Pick, useFieldLabels } from "./Mapping.tsx";
import { Preview } from "./Preview.tsx";
import { sampleOf, type Sample } from "./sample.ts";

const COLUMNS = "import-columns";
const FORM = "import-mapping";
const SAVE = "import-save-profile";
const CANCEL = "import-back";
const FAILURE = "import-profile-failure";
const LONGEST_NAME = 80;
const EURO = "EUR";

interface ColumnsProps {
  /** Null when a stored profile is edited without a file. Then there is no preview. */
  readonly file: File | null;
  /** The account of the file, or an empty text. */
  readonly accountId: string;
  /** The profile to change, or null for a new one. */
  readonly profile: Profile | null;
  readonly catalog: ImportCatalog;
  readonly actions: ImportActions;
  readonly title: string;
  /** What the button that saves says. */
  readonly save: string;
  readonly onSaved: (profile: Profile) => void;
  readonly onCancel: () => void;
}

/** How the columns of a CSV are read. */
export function Columns(props: ColumnsProps) {
  const { t } = useTranslation();
  const { file } = props;
  const place = useRef<HTMLDivElement>(null);
  const sample = useLoad(useCallback(() => sampleOf(file), [file]));
  useEffect(() => {
    place.current?.focus();
  }, []);
  return (
    <div ref={place} tabIndex={-1} className="import-received" data-testid={COLUMNS}>
      <Card title={props.title}>
        {sample.value === null
          ? <Waiting prefix={COLUMNS} what={t("import.what_file")} failure={sample.failure} onRetry={sample.reload} />
          : <ColumnsForm {...props} bytes={sample.value.bytes} />}
      </Card>
    </div>
  );
}

function startOf({ profile, catalog, accountId }: ColumnsProps, bytes: Sample["bytes"]): CsvOptions {
  const currency = catalog.accounts.find((account) => account.id === accountId)?.currency ?? EURO;
  return profile?.options ?? (bytes === null ? emptyOptions(currency) : guessOptions(bytes, currency));
}

/** A profile that reads nothing of this file stays as it is, and the file gets one of its own. */
function kept(profile: Profile | null, bytes: Sample["bytes"]): Profile | null {
  const other = bytes !== null && profile !== null && profile.options !== null && !fits(bytes, profile.options);
  return other ? null : profile;
}

/** The choices of the form, and the draft they make. */
function useDraft(props: ColumnsProps, bytes: Sample["bytes"]) {
  const { profile, catalog } = props;
  const [options, setOptions] = useState(() => startOf(props, bytes));
  const [name, setName] = useState(profile?.name ?? catalog.accounts.find((account) => account.id === props.accountId)?.name ?? "");
  const [accountId, setAccountId] = useState(profile === null ? props.accountId : profile.accountId ?? "");
  const cut = (change: Partial<CsvOptions>) => {
    const next = { ...options, ...change };
    setOptions(bytes === null ? next : recut(bytes, next));
  };
  const draft = (): ProfileDraft => ({
    code: profile?.code ?? profileCode(name, catalog.profiles.map((item) => item.code)),
    name: name.trim(),
    parser: CSV_PARSER,
    options: sentOptions(options),
    account_id: accountId === "" ? null : accountId,
  });
  return { options, setOptions, cut, name, setName, accountId, setAccountId, draft };
}

function ColumnsForm(props: ColumnsProps & { readonly bytes: Sample["bytes"] }) {
  const { t } = useTranslation();
  const { bytes, actions } = props;
  const [profile] = useState(() => kept(props.profile, bytes));
  const form = useDraft({ ...props, profile }, bytes);
  const { options } = form;
  const writing = useAction();
  const labels = useFieldLabels();
  const open = missingField(options);
  const missing = open !== null ? t("import.choose_field", { field: labels[open] }) : form.name.trim() === "" ? t("import.name_first") : null;
  const table = bytes === null ? null : sampleTable(bytes, options);
  const save = () => {
    if (missing === null) {
      writing.run(() => actions.saveProfile(form.draft(), profile?.id ?? null), props.onSaved);
    }
  };
  return (
    <form className="import-form" data-testid={FORM} onSubmit={preventThen(save)}>
      <p className="import-narrow">{t("import.wider")}</p>
      <CutFields options={options} onCut={form.cut} />
      <ColumnFields options={options} choices={table === null ? null : columnChoices(table, options)} labels={labels} onChange={form.setOptions} />
      <FormatFields options={options} onChange={form.setOptions} />
      {table === null ? null : <Preview table={table} options={options} />}
      <div className="import-fields">
        <Field label={t("import.name")}>
          {(control) => <input {...control} type="text" maxLength={LONGEST_NAME} value={form.name} onChange={(event) => { form.setName(event.target.value); }} />}
        </Field>
        <Pick
          label={t("import.use_for")}
          value={form.accountId}
          choices={[{ value: "", label: t("import.every_account") }, ...accountChoices(props)]}
          onChange={form.setAccountId}
        />
      </div>
      <Alert testId={FAILURE} failure={writing.failure} />
      <div className="import-next">
        <Button testId={CANCEL} onClick={props.onCancel}>{t("kit.cancel")}</Button>
        <Button type="submit" variant="primary" testId={SAVE} busy={writing.busy} blocked={missing}>{props.save}</Button>
      </div>
    </form>
  );
}

/** A profile that is saved to send a file has to fit the account of that file. */
function accountChoices({ catalog, accountId }: ColumnsProps) {
  return catalog.accounts
    .filter((account) => accountId === "" || account.id === accountId)
    .map((account) => ({ value: account.id, label: account.name }));
}
