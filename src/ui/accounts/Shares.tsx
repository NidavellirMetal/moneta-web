import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { preventThen } from "../../app/actions.ts";
import { parsePercent, percentText, sharers, shareSetOn, shareSum, WHOLE, type Member, type Scope, type ShareSet } from "../../domain/accounts.ts";
import { isoDate } from "../../domain/extra.ts";
import { formatDay } from "../../domain/format.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { Card } from "../kit/Card.tsx";
import { TextField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { useMissing } from "../useMissing.ts";
import type { SetupProps } from "./props.ts";

const PREFIX = "shares";
const DAY = "shares-day";
const PERCENT = "shares-percent";
const SUM = "shares-sum";
const SAVE = "shares-save";
const HISTORY = "shares-history";

type Props = SetupProps & { readonly scope: Scope };

/** What each adult pays of the joint scope. A share counts from its day until the next one. */
export function Shares({ scope, page, actions, now }: Props) {
  const { t } = useTranslation();
  const locale = useLocale();
  const loaded = useLoad(useCallback(() => actions.shares(scope.id), [actions, scope.id]));
  const what = t("accounts.shares_what");
  const today = isoDate(now);
  return (
    <Card title={t("accounts.share_of", { scope: labelText(scope.label, locale) })} testId={PREFIX}>
      <p className="muted">{t("accounts.share_text")}</p>
      {loaded.value === null
        ? <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />
        : (
          <>
            <Reloaded prefix={PREFIX} what={what} load={loaded} />
            <Form scope={scope} members={sharers(page.members, loaded.value)} sets={loaded.value} today={today} actions={actions} onSaved={loaded.reload} />
            <History sets={loaded.value} members={page.members} today={today} />
          </>
        )}
    </Card>
  );
}

function Form({ scope, members, sets, today, actions, onSaved }: {
  readonly scope: Scope;
  readonly members: readonly Member[];
  readonly sets: readonly ShareSet[];
  readonly today: string;
  readonly actions: SetupProps["actions"];
  readonly onSaved: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const action = useAction(scope.id);
  const fields = useRef<HTMLFormElement>(null);
  const attempt = useMissing(fields);
  const [day, setDay] = useState(`${today.slice(0, 7)}-01`);
  const [texts, setTexts] = useState<Readonly<Record<string, string>>>(() => startOf(members, sets, locale));
  const typed = members.map(({ id }) => texts[id] ?? "");
  const sum = shareSum(typed);
  const whole = sum === WHOLE && typed.every((value) => parsePercent(value) !== null);
  if (members.length === 0) {
    return <p>{t("accounts.share_nobody")}</p>;
  }
  const save = () => {
    if (attempt.refuse(day === "" || !whole)) {
      return;
    }
    const shares = members.map(({ id }, index) => ({ member_id: id, share_bp: parsePercent(typed[index] ?? "") ?? 0, valid_from: day }));
    action.run(() => actions.saveShares(scope.id, shares), () => {
      attempt.forget();
      onSaved();
      toast({ text: t("accounts.share_saved") });
    });
  };
  const wrong = (value: string) => attempt.tried > 0 && parsePercent(value) === null ? t("accounts.percent_wrong") : null;
  return (
    <form ref={fields} noValidate onSubmit={preventThen(save)}>
      <div className="filter-fields">
        <TextField label={t("accounts.share_from")} testId={DAY} type="date" value={day} error={attempt.tried > 0 && day === "" ? t("login.required") : null} onText={setDay} />
        {members.map(({ id, name }, index) => (
          <TextField
            key={id}
            label={t("accounts.percent_of", { name })}
            testId={PERCENT}
            value={typed[index] ?? ""}
            error={wrong(typed[index] ?? "")}
            onText={(value) => { setTexts((held) => ({ ...held, [id]: value })); }}
          />
        ))}
      </div>
      <p role="status" data-testid={SUM}>{whole ? t("accounts.sum_right") : t("accounts.sum_wrong", { sum: percentText(sum, locale) })}</p>
      {sets.some((set) => set.from === day) ? <p className="muted">{t("accounts.share_replaces")}</p> : null}
      <div className="actions"><Button variant="primary" type="submit" testId={SAVE} busy={action.busy}>{t("accounts.share_save")}</Button></div>
      <Alert failure={action.failure} />
    </form>
  );
}

/** The newest shares, or equal parts when the household has none. */
function startOf(members: readonly Member[], sets: readonly ShareSet[], locale: "pt-PT" | "en"): Readonly<Record<string, string>> {
  const newest = sets[0];
  const equal = Math.floor(WHOLE / Math.max(1, members.length));
  return Object.fromEntries(members.map(({ id }, index) => {
    const bp = newest === undefined ? equal + (index === 0 ? WHOLE - equal * members.length : 0) : newest.parts.find((part) => part.memberId === id)?.bp ?? 0;
    return [id, percentText(bp, locale)];
  }));
}

function History({ sets, members, today }: { readonly sets: readonly ShareSet[]; readonly members: readonly Member[]; readonly today: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const present = shareSetOn(sets, today);
  const nameOf = (id: string) => members.find((member) => member.id === id)?.name ?? t("joint.someone");
  if (sets.length === 0) {
    return <p>{t("accounts.share_none")}</p>;
  }
  return (
    <>
      <h3>{t("accounts.share_history")}</h3>
      <ul className="lines" data-testid={HISTORY}>
        {sets.map((set) => (
          <li key={set.from}>
            <span className="lines-main">
              <span>{t("accounts.since", { day: formatDay(set.from, locale) })}</span>
              <span className="muted">{set.parts.map((part) => `${nameOf(part.memberId)} ${percentText(part.bp, locale)} %`).join(" · ")}</span>
            </span>
            {set === present ? <Badge tone="ok">{t("accounts.in_force")}</Badge> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
