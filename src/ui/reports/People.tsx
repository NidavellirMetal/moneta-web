import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { reportHref } from "../../domain/reports.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { PendingNotice } from "../PendingNotice.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Amounts } from "./Amounts.tsx";
import type { ReportProps } from "./props.ts";

const PEOPLE = "reports-people";
const TABLE = "reports-people-table";
const EMPTY = "reports-empty";

/** What was spent on each member of the household in a year. */
export function People({ query, actions, onNavigate }: ReportProps) {
  const { t } = useTranslation();
  const { year } = query;
  const loaded = useLoad(useCallback(() => actions.people(year), [actions, year]));
  const what = t("reports.what");
  if (loaded.value === null) {
    return <Waiting prefix={PEOPLE} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  const { people } = loaded.value;
  return (
    <>
      <Reloaded prefix={PEOPLE} what={what} load={loaded} />
      <PendingNotice prefix={PEOPLE} report={loaded.value} onNavigate={onNavigate} />
      {people.length === 0 ? <EmptyState testId={EMPTY} text={t("reports.no_people", { year })} /> : (
        <Amounts
          title={t("reports.by_person")}
          note={<p className="muted">{t("reports.people_note")}</p>}
          name={t("reports.dim_beneficiary")}
          testId={TABLE}
          rows={people.map(({ id, name, totalMinor }) => ({
            id, name, minor: totalMinor, href: reportHref({ ...query, tab: "trends", dimension: "beneficiary", key: id }),
          }))}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}
