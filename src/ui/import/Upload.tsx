import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { ImportActions } from "../../api/imports.ts";
import type { Failure } from "../../api/outcome.ts";
import { preventThen } from "../../app/actions.ts";
import { formatInstant } from "../../domain/format.ts";
import { earlierImport, type ImportCatalog, type Profile, type Uploaded } from "../../domain/importRead.ts";
import { ACCEPTED, fileKind, fileSize, importHref, presetProfile, profilesFor, rejectFiles, withProfile, type FileProblem } from "../../domain/importWizard.ts";
import { errorText } from "../../i18n/messages.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Field } from "../kit/Field.tsx";
import { FileDrop } from "../kit/FileDrop.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { Columns } from "./Columns.tsx";
import { Received } from "./Received.tsx";

const FORM = "import-form";
const FILE = "import-file";
const ACCOUNT = "import-account";
const PROFILE = "import-profile";
const SEND = "import-upload";
const FAILURE = "import-failure";
const HINT = "import-configure-hint";
const CONFIGURE = "import-map";
const RETRY = "import-retry";
const EARLIER = "import-earlier";
const STAGE = "import-stage";
const REPEATED = "already_imported";

/** Refusals that pass with time. The person decides when to send the file again. */
const PASSING = new Set(["busy", "parser_unavailable"]);
/** The columns of a CSV are not the ones that were expected. */
const UNREAD = new Set(["header_missing", "layout_unrecognized", "unsupported_type", "profile_mismatch", "bad_date", "bad_amount"]);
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
  readonly onProfiles: (profiles: readonly Profile[]) => void;
  readonly onNavigate: (path: string) => void;
}

/** One file, its account, and what the engine found in it. */
export function Upload({ catalog, actions, onProfiles, onNavigate }: UploadProps) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<Choice>(() => startOf(catalog));
  const [step, setStep] = useState<"file" | "columns">("file");
  const [refusal, setRefusal] = useState<Failure | null>(null);
  const [received, setReceived] = useState<(Uploaded & { readonly fileName: string }) | null>(null);
  const sending = useAction();
  const { file, accountId } = choice;
  const send = (profileId: string) => {
    if (file !== null) {
      setRefusal(null);
      sending.run(
        () => actions.upload(accountId, file, isCsv(file) && profileId !== "" ? profileId : null),
        (uploaded) => { setReceived({ ...uploaded, fileName: file.name }); },
        setRefusal,
      );
    }
  };
  const choose = (next: Choice) => {
    setRefusal(null);
    setChoice(next);
  };
  if (received !== null) {
    return (
      <Received
        uploaded={received}
        actions={actions}
        onAgain={() => {
          choose({ ...choice, file: null });
          setReceived(null);
        }}
        onNavigate={onNavigate}
      />
    );
  }
  const profile = catalog.profiles.find((item) => item.id === choice.profileId) ?? null;
  return (
    <div className="import-steps">
      <FileStep
        catalog={catalog}
        choice={choice}
        busy={sending.busy}
        open={step === "file"}
        onChoice={choose}
        onConfigure={() => { setStep("columns"); }}
        onSend={() => { send(choice.profileId); }}
      >
        <Refusal failure={refusal} csv={isCsv(file) && step === "file"} actions={actions} onRetry={() => { send(choice.profileId); }} onNavigate={onNavigate} />
      </FileStep>
      <Card title={t("import.after")}>
        <p>{t("import.after_text")}</p>
      </Card>
      {step === "columns" ? (
        <Columns
          file={file}
          accountId={accountId}
          profile={profile}
          catalog={catalog}
          actions={actions}
          title={t("import.step_columns")}
          save={t("import.save_and_send")}
          onCancel={() => { setStep("file"); }}
          onSaved={(saved) => {
            onProfiles(withProfile(catalog.profiles, saved));
            choose({ ...choice, profileId: saved.id });
            setStep("file");
            send(saved.id);
          }}
        />
      ) : null}
    </div>
  );
}

function startOf({ accounts, profiles }: ImportCatalog): Choice {
  const [only, more] = accounts;
  const accountId = more === undefined ? only?.id ?? "" : "";
  return { file: null, problem: null, accountId, profileId: presetProfile(profiles, accountId) };
}

function isCsv(file: File | null): boolean {
  return file !== null && fileKind(file.name) === "csv";
}

/** The first step. It stays on the page, and locked, while the columns are chosen. */
function FileStep({ catalog, choice, busy, open, onChoice, onConfigure, onSend, children }: {
  readonly catalog: ImportCatalog;
  readonly choice: Choice;
  readonly busy: boolean;
  /** False while the columns are chosen. */
  readonly open: boolean;
  readonly onChoice: (choice: Choice) => void;
  readonly onConfigure: () => void;
  readonly onSend: () => void;
  /** Why the last file was refused. */
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  const { missing, old } = useMissing(choice, catalog);
  const csv = isCsv(choice.file);
  const configure = useRef<HTMLButtonElement>(null);
  useFocusBack(configure, open);
  return (
    <Card title={t("import.step_file")}>
      <form className="import-form" data-testid={FORM} onSubmit={preventThen(() => { if (missing === null && old === null) { onSend(); } })}>
        <fieldset className="import-choices" disabled={busy || !open}>
          <legend className="sr-only">{t("import.step_file")}</legend>
          <ChosenFile choice={choice} onChoice={onChoice} />
          <Field label={t("import.account")}>
            {(control) => (
              <select
                {...control}
                data-testid={ACCOUNT}
                value={choice.accountId}
                onChange={(event) => { onChoice({ ...choice, accountId: event.target.value, profileId: presetProfile(catalog.profiles, event.target.value) }); }}
              >
                <option value="">{t("import.choose")}</option>
                {catalog.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            )}
          </Field>
          {csv ? <ProfileField catalog={catalog} choice={choice} onChoice={onChoice} /> : null}
        </fieldset>
        <Stage busy={busy} />
        {children}
        {open ? (
          <div className="import-send">
            <Button type="submit" variant="primary" testId={SEND} busy={busy} blocked={missing ?? old}>{t("import.upload")}</Button>
            {csv ? <Button ref={configure} testId={CONFIGURE} busy={busy} blocked={missing} onClick={onConfigure}>{t("import.configure")}</Button> : null}
          </div>
        ) : null}
      </form>
    </Card>
  );
}

/** The button that opened the columns has the focus again when they close. */
function useFocusBack(button: RefObject<HTMLButtonElement | null>, open: boolean): void {
  const before = useRef(open);
  useEffect(() => {
    if (open && !before.current) {
      button.current?.focus();
    }
    before.current = open;
  }, [button, open]);
}

/** Only a CSV has a profile. The engine knows the other files. */
function ProfileField({ catalog, choice, onChoice }: { readonly catalog: ImportCatalog; readonly choice: Choice; readonly onChoice: (choice: Choice) => void }) {
  const { t } = useTranslation();
  return (
    <Field label={t("import.profile")} help={t("import.profile_help")}>
      {(control) => (
        <select {...control} data-testid={PROFILE} value={choice.profileId} onChange={(event) => { onChoice({ ...choice, profileId: event.target.value }); }}>
          <option value="">{t("import.automatic")}</option>
          {profilesFor(catalog.profiles, choice.accountId).map((profile) => (
            <option key={profile.id} value={profile.id}>{profile.options === null ? t("import.old_option", { name: profile.name }) : profile.name}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** What stops the upload. An `old` profile stops it too, but its columns can be set up. */
function useMissing({ file, accountId, profileId }: Choice, { accounts, profiles }: ImportCatalog): { readonly missing: string | null; readonly old: string | null } {
  const { t } = useTranslation();
  const account = accounts.find((item) => item.id === accountId);
  const usable = !isCsv(file) || profileId === "" || profiles.some((profile) => profile.id === profileId && profile.options !== null);
  const old = usable ? null : t("import.old_profile");
  if (file === null) {
    return { missing: t("import.file_first"), old };
  }
  if (account === undefined) {
    return { missing: t("import.account_first"), old };
  }
  return { missing: account.scoped ? null : t("import.no_scope", { name: account.name }), old };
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
function Refusal({ failure, csv, actions, onRetry, onNavigate }: {
  readonly failure: Failure | null;
  /** The columns can be set up from here. */
  readonly csv: boolean;
  readonly actions: ImportActions;
  readonly onRetry: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const code = failure === null ? "" : failure.code;
  const earlier = code === REPEATED ? earlierImport(failure?.body) : null;
  const plain = earlier === null ? failure : null;
  const retry = PASSING.has(code) ? { onRetry, retryTestId: RETRY } : {};
  return (
    <>
      <Alert testId={FAILURE} failure={plain} {...retry} />
      <Notice tone="info" testId={HINT}>{csv && UNREAD.has(code) ? t("import.configure_hint") : null}</Notice>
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
