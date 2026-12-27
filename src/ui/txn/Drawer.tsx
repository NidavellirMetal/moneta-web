import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions } from "../../api/ledger.ts";
import type { RunActions } from "../../api/reclassify.ts";
import { listHref, type LineFilter } from "../../domain/filters.ts";
import { formatDay, formatInstant } from "../../domain/format.ts";
import { splitFrom, type TxnCatalog, type TxnDetail } from "../../domain/txnRead.ts";
import { Button, ButtonLink } from "../kit/Button.tsx";
import { MoneyCell } from "../kit/MoneyCell.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useLoad } from "../remote.ts";
import { Reloaded, Waiting } from "../Remote.tsx";
import { SplitEditor } from "../SplitEditor.tsx";
import { isKind, KINDS, personName } from "./labels.ts";
import { Links } from "./Links.tsx";
import { Notes } from "./Notes.tsx";
import { History, Parts } from "./Parts.tsx";
import { useSubcategories } from "../useSubcategories.ts";
import { Why } from "./Why.tsx";

const LINE = "txn-line";
const HEADING = "txn-line-heading";
const CLOSE = "txn-close";
const EDIT = "txn-edit-parts";

interface LineProps {
  readonly catalog: TxnCatalog;
  readonly actions: LedgerActions;
  readonly runs: RunActions;
  readonly me: string;
  readonly filter: LineFilter;
  readonly onNavigate: (path: string) => void;
  /** The line as the engine has it after an edit. */
  readonly onSaved: (line: TxnDetail) => void;
}

/** One registered line over the list, or beside it on a wide page. */
export function Line({ id, edits, heading, ...props }: LineProps & {
  readonly id: string;
  /** Goes up with each edit in the list, because it can be an edit of this line. */
  readonly edits: number;
  /** Takes the focus when another line opens. */
  readonly heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const { actions, filter, onNavigate, onSaved } = props;
  const detail = useLoad(useCallback(() => actions.detail(id), [actions, id]));
  useReadAgain(edits, detail.reload);
  const [editing, setEditing] = useState(false);
  const close = listHref(filter);
  const saved = (line: TxnDetail) => {
    detail.replace(line);
    onSaved(line);
  };
  return (
    <section className="drawer" aria-labelledby={HEADING} data-testid={LINE} onKeyDown={closeOnEsc(editing, () => { onNavigate(close); })}>
      <div className="card-head">
        <h2 id={HEADING} ref={heading} tabIndex={-1}>{t("title.transaction")}</h2>
        <ButtonLink variant="quiet" testId={CLOSE} href={close} onNavigate={onNavigate}>{t("kit.close")}</ButtonLink>
      </div>
      {detail.value === null
        ? <Waiting prefix={LINE} what={t("txn.what_line")} failure={detail.failure} onRetry={detail.reload} />
        : (
          <>
            <Reloaded prefix={LINE} what={t("txn.what_line")} load={detail} />
            <Sections {...props} line={detail.value} editing={editing} onEditing={setEditing} onSaved={saved} onLinked={detail.reload} />
          </>
        )}
    </section>
  );
}

function useReadAgain(edits: number, reload: () => void): void {
  const read = useRef(edits);
  useEffect(() => {
    if (read.current !== edits) {
      read.current = edits;
      reload();
    }
  }, [edits, reload]);
}

/** Esc in a dialog or in a field is for them, and an open editor keeps what was typed. */
function closeOnEsc(editing: boolean, close: () => void) {
  return (event: KeyboardEvent) => {
    const inside = event.target instanceof Element && event.target.closest("dialog, input, select, textarea") !== null;
    if (event.key === "Escape" && !editing && !inside) {
      close();
    }
  };
}

function Sections({ line, editing, onEditing, onSaved, onLinked, ...props }: LineProps & {
  readonly line: TxnDetail;
  readonly editing: boolean;
  readonly onEditing: (editing: boolean) => void;
  readonly onLinked: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const { catalog, actions, me } = props;
  const subcategories = useSubcategories(actions, line.allocations.flatMap((part) => part.subcategoryId === null ? [] : [part.categoryId]));
  return (
    <>
      <Summary line={line} catalog={catalog} me={me} />
      <h3>{t("txn.section_parts")}</h3>
      {editing ? (
        <SplitEditor
          start={splitFrom(line, new Map(catalog.tags.map((tag) => [tag.id, tag.name])))}
          fees={line.links.filter((link) => link.linkType === "fx_fee" && link.toId === line.id).length}
          catalog={catalog}
          actions={actions}
          onSave={(body) => actions.save(line.id, body)}
          onSaved={(next) => {
            onSaved(next);
            onEditing(false);
            toast({ text: t("txn.saved") });
          }}
          onCancel={() => { onEditing(false); }}
        />
      ) : (
        <>
          <Parts parts={line.allocations} catalog={catalog} subcategories={subcategories.rows} />
          <div className="actions"><Button testId={EDIT} onClick={() => { onEditing(true); }}>{t("txn.edit_parts")}</Button></div>
        </>
      )}
      <Why line={line} {...props} />
      <Links line={line} onChanged={onLinked} {...props} />
      <Notes line={line} actions={actions} onSaved={onSaved} />
      <Origin line={line} catalog={catalog} />
      <History events={line.audit} catalog={catalog} me={me} />
    </>
  );
}

function Summary({ line, catalog, me }: { readonly line: TxnDetail; readonly catalog: TxnCatalog; readonly me: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const at = formatInstant(line.confirmedAt, locale);
  const by = line.confirmedBy === me ? t("txn.confirmed_you", { at }) : t("txn.confirmed_by", { name: personName(catalog, line.confirmedBy) ?? t("txn.someone"), at });
  return (
    <div className="line-sum">
      <p className="line-text" data-testid="txn-description">{line.description}</p>
      <p className="line-amount" data-testid="txn-amount"><MoneyCell minor={line.amountMinor} /></p>
      <p className="muted">{[formatDay(line.valueDate, locale, "long"), accountName(catalog, line.accountId)].join(" · ")}</p>
      {line.confirmedAt === "" ? null : <p className="muted" data-testid="txn-confirmed">{by}</p>}
    </div>
  );
}

function accountName(catalog: TxnCatalog, id: string): string {
  return catalog.accounts.find((account) => account.id === id)?.name ?? id;
}

/** What the bank said. */
function Origin({ line, catalog }: { readonly line: TxnDetail; readonly catalog: TxnCatalog }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const facts = [
    { id: "text", term: t("txn.raw_text"), value: line.description },
    { id: "merchant", term: t("txn.merchant"), value: line.merchantKey },
    { id: "value", term: t("txn.value_date"), value: formatDay(line.valueDate, locale) },
    { id: "booking", term: t("txn.booking_date"), value: formatDay(line.bookingDate, locale) },
    { id: "kind", term: t("txn.kind"), value: isKind(line.txnType) ? t(KINDS[line.txnType]) : line.txnType },
    { id: "account", term: t("txn.account"), value: accountName(catalog, line.accountId) },
  ];
  return (
    <>
      <h3>{t("txn.section_origin")}</h3>
      <dl className="facts" data-testid="txn-origin">
        {facts.filter((fact) => fact.value !== "").map((fact) => <div key={fact.id} className="fact"><dt>{fact.term}</dt><dd>{fact.value}</dd></div>)}
      </dl>
    </>
  );
}
