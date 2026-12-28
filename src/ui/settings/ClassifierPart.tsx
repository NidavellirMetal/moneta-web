import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { SettingsActions } from "../../api/settings.ts";
import { formatInstant, formatRate } from "../../domain/format.ts";
import type { Classifier, ShareKey } from "../../domain/settings.ts";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Notice } from "../kit/Notice.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { useJob, type JobPhase } from "../useJob.ts";

const PREFIX = "classifier";
/** The version is a digest, and its start is enough to tell two apart. */
const VERSION = 12;
const NONE = "classifier-none";
const FIGURES = "classifier-figures";
const RETRAIN = "classifier-retrain";
const JOB = "classifier-job";
const DEAD = "classifier-dead";
const FAILED = "classifier-error-retrain";

/** What the classifier learned from, how often it is right, and the way to teach it again. */
export function ClassifierPart({ actions }: { readonly actions: SettingsActions }) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.classifier(), [actions]));
  const asking = useAction();
  const { phase, follow, again } = useJob(actions, loaded.reload);
  const what = t("set.classifier_what");
  const texts: Readonly<Record<JobPhase, string | null>> = {
    idle: null,
    waiting: t("set.training"),
    late: t("set.training_late"),
    done: t("set.trained"),
    dead: null,
  };
  return (
    <Card title={t("set.classifier")} testId={PREFIX}>
      <p className="muted">{t("set.classifier_text")}</p>
      {loaded.value === null
        ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={PREFIX} what={what} load={loaded} />
            {loaded.value.active === null ? <p data-testid={NONE}>{t("set.classifier_none")}</p> : <Figures active={loaded.value.active} />}
            <div className="actions">
              <Button testId={RETRAIN} busy={asking.busy || phase === "waiting"} onClick={() => { asking.run(actions.retrain, ({ jobId }) => { follow(jobId); }); }}>{t("set.retrain")}</Button>
            </div>
            <Alert testId={FAILED} failure={asking.failure} />
            <Notice tone={phase === "done" ? "ok" : "info"} testId={JOB} action={phase === "late" ? <Button onClick={again}>{t("set.look_again")}</Button> : null}>{texts[phase]}</Notice>
            <Notice tone="error" testId={DEAD}>{phase === "dead" ? t("set.training_failed") : null}</Notice>
          </>
        )}
    </Card>
  );
}

const SHARE_KEY = { scope: "set.right_scope", label: "set.right_label", three: "set.right_three" } as const;
const SHARES: readonly ShareKey[] = ["scope", "label", "three"];

function Figures({ active }: { readonly active: Classifier }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const measured = SHARES.flatMap((key) => {
    const share = active.shares[key];
    return share === null ? [] : [{ key, share }];
  });
  return (
    <>
      <p>{t("set.learned", { count: active.samples, when: formatInstant(active.trainedAt, locale) })}</p>
      {measured.length === 0 ? <p>{t("set.unmeasured")}</p> : (
        <dl className="stats" data-testid={FIGURES}>
          {measured.map(({ key, share }) => <div key={key} className="stat"><dt>{t(SHARE_KEY[key])}</dt><dd>{formatRate(share, locale)}</dd></div>)}
        </dl>
      )}
      <p className="muted">{t("set.version", { version: active.version.slice(0, VERSION) })}</p>
    </>
  );
}
