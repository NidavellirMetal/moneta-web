import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { TagLine } from "../../api/reports.ts";
import { EVERY_LINE, listHref } from "../../domain/filters.ts";
import { formatDay, type Locale } from "../../domain/format.ts";
import { reportDays, reportHref, type ReportQuery } from "../../domain/reports.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { PendingNotice } from "../PendingNotice.tsx";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { Amounts } from "./Amounts.tsx";
import type { ReportProps } from "./props.ts";

const TAGS = "reports-tags";
const TABLE = "reports-tags-table";
const EMPTY = "reports-empty";

/** What each tag cost in a year, such as a trip. */
export function Tags({ query, actions, onNavigate }: ReportProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { year } = query;
  const loaded = useLoad(useCallback(() => actions.tags(year), [actions, year]));
  const what = t("reports.what");
  if (loaded.value === null) {
    return <Waiting prefix={TAGS} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  const { tags } = loaded.value;
  return (
    <>
      <Reloaded prefix={TAGS} what={what} load={loaded} />
      <PendingNotice prefix={TAGS} report={loaded.value} onNavigate={onNavigate} />
      {tags.length === 0 ? <EmptyState testId={EMPTY} text={t("reports.no_tags", { year })} /> : (
        <Amounts
          title={t("reports.by_tag")}
          name={t("reports.dim_tag")}
          detail={t("reports.days")}
          testId={TABLE}
          rows={tags.map((tag) => ({ id: tag.name, name: tag.name, minor: tag.totalMinor, detail: daysOf(tag, locale), href: linesOf(tag, query) }))}
          onNavigate={onNavigate}
        />
      )}
    </>
  );
}

function daysOf({ first, last }: TagLine, locale: Locale): string {
  return first === last ? formatDay(first, locale) : `${formatDay(first, locale)} – ${formatDay(last, locale)}`;
}

/** The lines of the tag in this year, or its months when the list cannot filter by it. */
function linesOf(tag: TagLine, query: ReportQuery): string {
  return tag.id === ""
    ? reportHref({ ...query, tab: "trends", dimension: "tag", key: tag.name })
    : listHref({ ...EVERY_LINE, ...reportDays({ year: query.year, years: 1 }), tag: tag.id });
}
