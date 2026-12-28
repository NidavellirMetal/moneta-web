import { useTranslation } from "react-i18next";

import { EVERY_LINE, lineHref } from "../../domain/filters.ts";
import { formatMinor, type Locale } from "../../domain/format.ts";
import type { DiffRow, Part } from "../../domain/reclassify.ts";
import { codeLabel } from "../../domain/review.ts";
import { labelText, type Subcategory, type TxnCatalog } from "../../domain/txnRead.ts";
import { Badge } from "../kit/Badge.tsx";
import { openLink } from "../kit/links.ts";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { memberName } from "../txn/labels.ts";

const PREFIX = "run-row";

export interface Names {
  readonly catalog: TxnCatalog;
  readonly subcategories: readonly Subcategory[];
}

/** The lines of a preview, each with its labels before and after. With `onTick`, each line has its own box. */
export function RunDiff({ label, rows, names, ticks, onTick, onNavigate }: {
  readonly label: string;
  readonly rows: readonly DiffRow[];
  readonly names: Names;
  readonly ticks?: readonly string[] | undefined;
  readonly onTick?: ((id: string) => void) | undefined;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <ul className="act-list" aria-label={label}>
      {rows.map((row) => {
        const before = partsText(row.before, names, locale);
        const after = partsText(row.after, names, locale);
        return (
          <li key={row.txnId} data-testid={`${PREFIX}-${row.txnId}`}>
            {onTick === undefined ? null : (
              <input
                type="checkbox"
                aria-label={t("run.accept_row", { before, after, amount: formatMinor(totalOf(row.after), locale) })}
                checked={ticks?.includes(row.txnId) === true}
                onChange={() => { onTick(row.txnId); }}
              />
            )}
            <dl className="diff">
              <div><dt>{t("run.before")}</dt><dd>{before}</dd></div>
              <div><dt>{t("run.after")}</dt><dd><strong>{after}</strong></dd></div>
            </dl>
            <div className="diff-end">
              <MoneyCell minor={totalOf(row.after)} />
              {row.applied ? <Badge tone="ok">{t("run.applied")}</Badge> : null}
              <a href={lineHref(row.txnId, EVERY_LINE)} onClick={openLink(onNavigate)}>{t("run.open_line")}</a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function totalOf(parts: readonly Part[]): number {
  return parts.reduce((sum, part) => sum + part.amount, 0);
}

/** The labels of every part. A line with one part needs no amount for it. */
function partsText(parts: readonly Part[], names: Names, locale: Locale): string {
  return parts.map((part) => {
    const text = partText(part, names, locale);
    return parts.length === 1 ? text : `${text} (${formatMinor(part.amount, locale)})`;
  }).join(" + ");
}

function partText(part: Part, { catalog, subcategories }: Names, locale: Locale): string {
  const owner = catalog.categories.find((row) => row.code === part.category)?.id;
  const sub = subcategories.find((row) => row.code === part.subcategory && row.categoryId === owner);
  const labels = [
    codeLabel(catalog.scopes, part.scope, locale),
    codeLabel(catalog.categories, part.category, locale),
    sub === undefined ? part.subcategory : labelText(sub.label, locale),
  ];
  const person = memberName(catalog, part.beneficiaryId);
  const extras = [...(person === null ? [] : [person]), ...part.tags];
  return [labels.filter((label) => label !== "").join(" › "), ...extras].join(" · ");
}
