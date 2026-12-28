import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import type { Failure } from "../../api/outcome.ts";
import { preventThen } from "../../app/actions.ts";
import { formatInstant } from "../../domain/format.ts";
import { earlierImport, type ImportCatalog, type Uploaded } from "../../domain/importRead.ts";
import { ACCEPTED, fileKind, fileSize, importHref, presetProfile, profilesFor, rejectFiles, type FileProblem } from "../../domain/importWizard.ts";
import { errorText } from "../../i18n/messages.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Field } from "../kit/Field.tsx";
import { FileDrop } from "../kit/FileDrop.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { Received } from "./Received.tsx";

const FORM = "import-form";
const FILE = "import-file";
const ACCOUNT = "import-account";
const PROFILE = "import-profile";
const SEND = "import-upload";
const FAILURE = "import-failure";
const RETRY = "import-retry";
const EARLIER = "import-earlier";
const STAGE = "import-stage";
const REPEATED = "already_imported";

/** Refusals that pass with time. The person decides when to send the file again. */
const PASSING = new Set(["busy", "parser_unavailable"]);
/** Sending is quick at home. After this long, the engine is reading the file. */
const SENT_MS = 1000;

/** What the person chose. A failure changes nothing of it. */
interface Choice {
  readonly file: File | null;
  readonly problem: FileProblem | null;
  readonly accountId: string;
  /** An empty text lets the engine recognise the file. */
  readonly profileId: string;
}

interface UploadProps {
  readonly catalog: ImportCatalog;
  readonly actions: ImportActions;
  readonly onNavigate: (path: string) => void;
}

/** One file, its account, and what the engine found in it. */
export function Upload(props: UploadProps) {
  const [choice, setChoice] = useState<Choice>(() => startOf(props.catalog));
  const [received, setReceived] = useState<(Uploaded & { readonly fileName: string }) | null>(null);
  if (received !== null) {
    return (
      <Received
        uploaded={received}
        actions={props.actions}
        onAgain={() => {
          setChoice({ ...choice, file: null });
          setReceived(null);
        }}
        onNavigate={props.onNavigate}
      />
    );
  }
  return <FileStep {...props} choice={choice} onChoice={setChoice} onReceived={(uploaded, fileName) => { setReceived({ ...uploaded, fileName }); }} />;
}

function startOf({ accounts, profiles }: ImportCatalog): Choice {
  const [only, more] = accounts;
  const accountId = more === undefined ? only?.id ?? "" : "";
  return { file: null, problem: null, accountId, profileId: presetProfile(profiles, accountId) };
}

function FileStep({ catalog, actions, choice, onChoice, onReceived, onNavigate }: UploadProps & {
  readonly choice: Choice;
  readonly onChoice: (choice: Choice) => void;
  readonly onReceived: (uploaded: Uploaded, fileName: string) => void;
}) {
  const { t } = useTranslation();
  const { file, accountId, profileId } = choice;
  const csv = file !== null && fileKind(file.name) === "csv";
  const sending = useAction([file?.name, file?.size, file?.lastModified, accountId, profileId].join("\n"));
  const missing = useMissing(choice, catalog);
  const send = () => {
    if (file !== null && missing === null) {
      sending.run(() => actions.upload(accountId, file, csv && profileId !== "" ? profileId : null), (uploaded) => { onReceived(uploaded, file.name); });
    }
  };
  return (
    <div className="import-steps">
      <Card title={t("import.step_file")}>
        <form className="import-form" data-testid={FORM} onSubmit={preventThen(send)}>
          <fieldset className="import-choices" disabled={sending.busy}>
            <legend className="sr-only">{t("import.step_file")}</legend>
            <ChosenFile choice={choice} onChoice={onChoice} />
            <Field label={t("import.account")}>
              {(control) => (
                <select
                  {...control}
                  data-testid={ACCOUNT}
                  value={accountId}
                  onChange={(event) => { onChoice({ ...choice, accountId: event.target.value, profileId: presetProfile(catalog.profiles, event.target.value) }); }}
                >
                  <option value="">{t("import.choose")}</option>
                  {catalog.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select>
              )}
            </Field>
            {csv ? (
              <Field label={t("import.profile")} help={t("import.profile_help")}>
                {(control) => (
                  <select {...control} data-testid={PROFILE} value={profileId} onChange={(event) => { onChoice({ ...choice, profileId: event.target.value }); }}>
                    <option value="">{t("import.automatic")}</option>
                    {profilesFor(catalog.profiles, accountId).map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
                  </select>
                )}
              </Field>
            ) : null}
          </fieldset>
          <Stage busy={sending.busy} />
          <Refusal failure={sending.failure} actions={actions} onRetry={send} onNavigate={onNavigate} />
          <Button type="submit" variant="primary" testId={SEND} busy={sending.busy} blocked={missing}>{t("import.upload")}</Button>
        </form>
      </Card>
      <Card title={t("import.after")}>
        <p>{t("import.after_text")}</p>
      </Card>
    </div>
  );
}

/** What stops the upload, or null. */
function useMissing({ file, accountId }: Choice, { accounts }: ImportCatalog): string | null {
  const { t } = useTranslation();
  if (file === null) {
    return t("import.file_first");
  }
  const account = accounts.find((item) => item.id === accountId);
  if (account === undefined) {
    return t("import.account_first");
  }
  return account.scoped ? null : t("import.no_scope", { name: account.name });
}

function ChosenFile({ choice, onChoice }: { readonly choice: Choice; readonly onChoice: (choice: Choice) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { file, problem } = choice;
  const texts: Readonly<Record<FileProblem, () => string>> = {
    one: () => t("import.one"),
    kind: () => t("import.kind"),
    too_large: () => t("import.too_large"),
  };
  return (
    <FileDrop
      testId={FILE}
      prompt={t("import.drop")}
      help={t("import.limit")}
      accept={ACCEPTED}
      chosen={file === null ? null : { name: file.name, size: fileSize(file.size, locale) }}
      error={problem === null ? null : texts[problem]()}
      onFiles={(files) => {
        const found = rejectFiles(files);
        onChoice({ ...choice, problem: found, file: found === null ? files[0] ?? null : null });
      }}
      onRemove={() => { onChoice({ ...choice, file: null, problem: null }); }}
    />
  );
}

/** The browser does not say how much was sent, so the bar has no value. */
function Stage({ busy }: { readonly busy: boolean }) {
  return <div className="region" role="status" data-testid={STAGE}>{busy ? <StageText /> : null}</div>;
}

function StageText() {
  const { t } = useTranslation();
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => { setReading(true); }, SENT_MS);
    return () => { clearTimeout(timer); };
  }, []);
  const text = t(reading ? "import.reading" : "import.sending");
  return (
    <div className="stage">
      <progress aria-label={text} />
      <p>{text}</p>
    </div>
  );
}

/** Why the file was refused. The engine names the import that already has the file. */
function Refusal({ failure, actions, onRetry, onNavigate }: {
  readonly failure: Failure | null;
  readonly actions: ImportActions;
  readonly onRetry: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const earlier = failure?.code === REPEATED ? earlierImport(failure.body) : null;
  const plain = earlier === null ? failure : null;
  const retry = plain !== null && PASSING.has(plain.code) ? { onRetry, retryTestId: RETRY } : {};
  return (
    <>
      <Alert testId={FAILURE} failure={plain} {...retry} />
      <Earlier id={earlier} actions={actions} onNavigate={onNavigate} />
    </>
  );
}

function Earlier({ id, actions, onNavigate }: {
  readonly id: string | null;
  readonly actions: ImportActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = useLocale();
  const read = useCallback(() => actions.read(id ?? ""), [actions, id]);
  const found = useLoad(id === null ? null : read).value;
  if (id === null || found === null) {
    return <Notice tone="warn" testId={EARLIER}>{id === null ? null : errorText(i18n, REPEATED)}</Notice>;
  }
  return (
    <Notice
      tone="warn"
      testId={EARLIER}
      action={<ButtonLink href={importHref(found)} onNavigate={onNavigate}>{t(found.pending > 0 ? "import.continue" : "import.open_history")}</ButtonLink>}
    >
      {t("import.earlier", { name: found.fileName, date: formatInstant(found.createdAt, locale), account: found.accountName })}
    </Notice>
  );
}
