import { useCallback, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { RuleCatalog } from "../../api/ruleCatalog.ts";
import type { EditorActions, TestReport } from "../../api/ruleEditor.ts";
import { EVERY_LINE, lineHref } from "../../domain/filters.ts";
import { parseMinor, type Locale } from "../../domain/format.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { Field, MoneyField } from "../kit/Field.tsx";
import { openLink } from "../kit/links.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { PickField } from "../PickField.tsx";
import { useAction, useDebounced, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { SIGN_TEXT, SIGNS } from "./sentences.ts";

const PREFIX = "editor";
const PAUSE_MS = 400;
const SAMPLE = 20;

const PERIODS = { "3m": "rule.period_3m", "12m": "rule.period_12m", "24m": "rule.period_24m", all: "rule.period_all" } as const;

type Period = keyof typeof PERIODS;

const PERIOD_IDS = Object.keys(PERIODS) as Period[];

const TRIED = { no: "rule.tried_no", matched: "rule.tried_matched", decided: "rule.tried_decided" } as const;

/** The rule on the screen, as the engine tests it. */
export interface Tested {
  readonly match: Record<string, unknown>;
  readonly action: Record<string, unknown>;
  /** The place to test it in. Without one it goes after every other rule. */
  readonly priority: number | null;
}

interface PaneProps {
  /** Null while something is missing in the form. */
  readonly rule: Tested | null;
  readonly catalog: RuleCatalog;
  readonly actions: Pick<EditorActions, "testRule">;
  readonly onNavigate: (path: string) => void;
}

/** What the rule would do, with the lines of a period and with one line that the person writes. Nothing changes. */
export function TestPane(props: PaneProps) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<Period>("12m");
  const tested = useTest(props.actions, props.rule, period);
  return (
    <Card title={t("rule.trial")} testId={`${PREFIX}-trial`}>
      <p>{t("rule.trial_text")}</p>
      <ToggleGroup label={t("rule.period")} items={PERIOD_IDS.map((id) => ({ id, label: t(PERIODS[id]) }))} value={period} onChange={setPeriod} />
      <Alert testId={`${PREFIX}-test-error`} retryTestId={`${PREFIX}-test-retry`} failure={tested.failure} onRetry={tested.reload} />
      <div role="status">{tested.value === null ? <Before missing={props.rule === null} failed={tested.failure !== null} /> : <Figures report={tested.value} />}</div>
      {tested.value === null ? null : <Sample report={tested.value} onNavigate={props.onNavigate} />}
      <OneLine {...props} />
    </Card>
  );
}

/** Why there is no result yet. After a failure the error says it. */
function Before({ missing, failed }: { readonly missing: boolean; readonly failed: boolean }) {
  const { t } = useTranslation();
  if (missing) {
    return <p>{t("rule.trial_missing")}</p>;
  }
  return failed ? null : <p>{t("rule.trial_running")}</p>;
}

function useTest(actions: PaneProps["actions"], rule: Tested | null, period: Period) {
  const signature = rule === null ? "" : JSON.stringify(rule);
  const settled = useDebounced(signature, PAUSE_MS);
  const read = useCallback(
    () => actions.testRule({ ...bodyOf(JSON.parse(settled) as Tested), period, limit: SAMPLE }),
    [actions, period, settled],
  );
  return useLoad(signature === "" || signature !== settled ? null : read);
}

function Figures({ report }: { readonly report: TestReport }) {
  const { t } = useTranslation();
  const figures = [
    { id: "matched", label: t("rule.matched"), count: report.matched },
    { id: "changes", label: t("rule.changes"), count: report.changes },
    { id: "pending", label: t("rule.pending"), count: report.pending },
  ];
  return (
    <>
      <dl className="period-figures" data-testid={`${PREFIX}-report`}>
        {figures.map(({ id, label, count }) => <div key={id} className="period-figure"><dt>{label}</dt><dd>{count}</dd></div>)}
      </dl>
      {report.truncated ? <p>{t("rule.truncated")}</p> : null}
    </>
  );
}

function Sample({ report, onNavigate }: { readonly report: TestReport; readonly onNavigate: (path: string) => void }) {
  const { t } = useTranslation();
  if (report.sample.length === 0) {
    return null;
  }
  return (
    <details>
      <summary>{t("rule.sample", { count: report.sample.length })}</summary>
      <ul className="act-list">
        {report.sample.map((row) => (
          <li key={row.id}>
            <div>
              <a href={lineHref(row.id, EVERY_LINE)} onClick={openLink(onNavigate)}>{row.description}</a>
              <span className="rule-marks">
                {row.shadowedBy === null ? null : <Badge>{t("rule.shadowed", { name: row.shadowedBy })}</Badge>}
                {row.manual ? <Badge>{t("rule.by_hand")}</Badge> : null}
                {row.linked ? <Badge>{t("rule.by_link")}</Badge> : null}
              </span>
            </div>
            <MoneyCell minor={row.amountMinor} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A line that the person makes up. */
interface Line {
  readonly text: string;
  readonly amount: string;
  readonly sign: (typeof SIGNS)[number];
  readonly account: string;
}

/** The made-up line for the engine, or null while something is missing. */
function inventedOf({ text, amount, sign, account }: Line, locale: Locale) {
  const minor = parseMinor(amount, locale);
  return text.trim() === "" || account === "" || !minor.ok
    ? null
    : { description: text.trim(), amount_minor: Math.abs(minor.minor), sign, account_id: account };
}

function needed(t: TFunction, rule: Tested | null, line: object | null): string | null {
  if (rule === null) {
    return t("rule.trial_missing");
  }
  return line === null ? t("rule.adhoc_missing") : null;
}

/** Without a place the engine tests the rule after every other one. */
function bodyOf({ priority, ...body }: Tested) {
  return priority === null ? body : { ...body, priority };
}

function OneLine({ rule, catalog, actions }: PaneProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [line, setLine] = useState<Line>({ text: "", amount: "", sign: "debit", account: catalog.accounts[0]?.id ?? "" });
  const change = (part: Partial<Line>) => { setLine({ ...line, ...part }); };
  const scope = JSON.stringify([line, rule]);
  const trying = useAction(scope);
  const [found, setFound] = useState<{ readonly scope: string; readonly tried: TestReport["tried"] } | null>(null);
  const tried = found?.scope === scope ? found.tried : null;
  const invented = inventedOf(line, locale);
  const run = () => {
    if (rule !== null && invented !== null) {
      trying.run(
        () => actions.testRule({ ...bodyOf(rule), limit: 1, ad_hoc: invented }),
        (result) => { setFound({ scope, tried: result.tried }); },
      );
    }
  };
  return (
    <details>
      <summary>{t("rule.adhoc")}</summary>
      <div className="editor-fields">
        <Field label={t("txn.description")}>
          {(control) => <input {...control} autoComplete="off" maxLength={200} data-testid={`${PREFIX}-adhoc-text`} value={line.text} onChange={(event) => { change({ text: event.target.value }); }} />}
        </Field>
        <MoneyField label={t("rule.field_amount")} text={line.amount} testId={`${PREFIX}-adhoc-amount`} onText={(amount) => { change({ amount }); }} />
        <PickField label={t("rule.field_account")} value={line.account} options={catalog.accounts} empty={t("txn.choose")} onPick={(account) => { change({ account }); }} />
        <ToggleGroup label={t("rule.field_sign")} items={SIGNS.map((id) => ({ id, label: t(SIGN_TEXT[id]) }))} value={line.sign} onChange={(sign) => { change({ sign }); }} />
      </div>
      <div className="actions">
        <Button testId={`${PREFIX}-adhoc`} busy={trying.busy} blocked={needed(t, rule, invented)} onClick={run}>{t("rule.test")}</Button>
      </div>
      <Alert testId={`${PREFIX}-adhoc-error`} failure={trying.failure} />
      <p role="status" data-testid={`${PREFIX}-adhoc-result`}>{tried === null ? null : t(TRIED[tried])}</p>
    </details>
  );
}
