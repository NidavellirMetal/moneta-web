import { useTranslation } from "react-i18next";

import type { Subcategory } from "../../api/nextContract.ts";
import { formatInstant } from "../../domain/format.ts";
import { partSource, type TxnAudit, type TxnCatalog, type TxnPart } from "../../domain/txnRead.ts";
import { Badge } from "../kit/Badge.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { sourceLabel } from "../review/labels.ts";
import { choiceName, personName } from "./labels.ts";

/** What each part of a line is for. */
export function Parts({ parts, catalog, subcategories }: {
  readonly parts: readonly TxnPart[];
  readonly catalog: TxnCatalog;
  readonly subcategories: readonly Subcategory[];
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const nameOf = (rows: readonly { readonly id: string; readonly name: string }[], id: string) => rows.find((row) => row.id === id)?.name ?? id;
  return (
    <ul className="lines" data-testid="txn-parts">
      {parts.map((part) => {
        const labels = [
          choiceName(catalog.scopes, part.scopeId, locale),
          choiceName(catalog.categories, part.categoryId, locale),
          // The names arrive after the line. An id says nothing until then.
          subcategories.some((row) => row.id === part.subcategoryId) ? choiceName(subcategories, part.subcategoryId ?? "", locale) : "",
        ];
        return (
          <li key={part.id}>
            <span className="lines-main">{labels.filter((word) => word !== "").join(" · ")}</span>
            <MoneyCell minor={part.amountMinor} />
            <span className="lines-more">
              {part.beneficiaryId === null ? null : <span>{t("txn.for", { name: nameOf(catalog.members ?? [], part.beneficiaryId) })}</span>}
              {part.tagIds.map((id) => <Badge key={id}>{nameOf(catalog.tags, id)}</Badge>)}
              {part.note === "" ? null : <span>{part.note}</span>}
              <span className="muted">{t("txn.labels_from", { source: sourceLabel(t, partSource(part.source)) })}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const ACTIONS = {
  confirm: "txn.did_confirm",
  create: "txn.did_create",
  note: "txn.did_note",
  allocate: "txn.did_allocate",
  bulk: "txn.did_bulk",
  link: "txn.did_link",
  unlink: "txn.did_unlink",
  follow: "txn.did_follow",
  reclassify: "txn.did_reclassify",
  reclassify_revert: "txn.did_reclassify_revert",
} as const;

function isAction(value: string): value is keyof typeof ACTIONS {
  return Object.hasOwn(ACTIONS, value);
}

/** What happened to a line, the oldest first. */
export function History({ events, catalog, me }: { readonly events: readonly TxnAudit[]; readonly catalog: TxnCatalog; readonly me: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const who = (id: string) => {
    if (id === "") {
      return t("txn.by_app");
    }
    return id === me ? t("txn.by_you") : t("txn.by_person", { name: personName(catalog, id) ?? t("txn.someone") });
  };
  return (
    <>
      <h3>{t("txn.section_history")}</h3>
      {events.length === 0 ? <p className="muted">{t("txn.no_history")}</p> : (
        <ol className="lines" data-testid="txn-audit">
          {events.map((event) => (
            <li key={event.id}>
              <span className="lines-main">{isAction(event.action) ? t(ACTIONS[event.action]) : event.action}</span>
              <span className="lines-more"><time className="muted" dateTime={event.at}>{formatInstant(event.at, locale)}</time><span className="muted">{who(event.userId)}</span></span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
