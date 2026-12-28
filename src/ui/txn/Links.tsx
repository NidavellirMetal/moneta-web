import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { LedgerActions, NewLink } from "../../api/ledger.ts";
import { lineHref, type LineFilter } from "../../domain/filters.ts";
import { LINK_TYPES, type LinkType, type TxnDetail, type TxnLinkView } from "../../domain/txnRead.ts";
import { Button } from "../kit/Button.tsx";
import { Dialog } from "../kit/Dialog.tsx";
import { Field } from "../kit/Field.tsx";
import { openLink } from "../kit/links.ts";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert } from "../Remote.tsx";
import { lineWords, LinePicker } from "./LinePicker.tsx";

const LINKS = "txn-links";
const ADD = "txn-link-add";
const FORM = "txn-link-form";
const KIND = "txn-link-kind";
const SAVE = "txn-link-save";
const REMOVE = "txn-link-remove";
const REMOVING = "txn-link-removing";
const FOUND = "txn-link-found";

/** What the other line is to the open one. A link starts at the line that depends. */
type Role = `${LinkType}_${"from" | "to"}`;

const ROLES: Readonly<Record<Role, `txn.role_${Role}`>> = {
  fx_fee_from: "txn.role_fx_fee_from",
  fx_fee_to: "txn.role_fx_fee_to",
  refund_from: "txn.role_refund_from",
  refund_to: "txn.role_refund_to",
  card_settlement_from: "txn.role_card_settlement_from",
  card_settlement_to: "txn.role_card_settlement_to",
  cash_withdrawal_from: "txn.role_cash_withdrawal_from",
  cash_withdrawal_to: "txn.role_cash_withdrawal_to",
};

const CHOICES = LINK_TYPES.flatMap((type): readonly Role[] => [`${type}_from`, `${type}_to`]);

function roleOf(link: TxnLinkView, id: string): Role | null {
  const type = LINK_TYPES.find((known) => known === link.linkType);
  return type === undefined ? null : link.fromId === id ? `${type}_to` : `${type}_from`;
}

function newLink(role: Role, id: string, otherId: string): NewLink {
  const linkType = LINK_TYPES.find((type) => role.startsWith(type)) ?? "refund";
  return role.endsWith("_from") ? { linkType, fromId: otherId, toId: id } : { linkType, fromId: id, toId: otherId };
}

interface LinksProps {
  readonly line: TxnDetail;
  readonly actions: LedgerActions;
  readonly filter: LineFilter;
  readonly onNavigate: (path: string) => void;
  /** A link was added or taken away. */
  readonly onChanged: () => void;
}

/** The lines that belong to this one, such as its exchange fee or its refund. */
export function Links(props: LinksProps) {
  const { t } = useTranslation();
  const { line, onChanged } = props;
  const [adding, setAdding] = useState(false);
  return (
    <>
      <h3>{t("txn.section_links")}</h3>
      {line.links.length === 0 ? <p className="muted">{t("txn.no_links")}</p> : (
        <ul className="lines" data-testid={LINKS}>
          {line.links.map((link) => <Linked key={link.id} link={link} {...props} />)}
        </ul>
      )}
      <div className="actions"><Button testId={ADD} onClick={() => { setAdding(true); }}>{t("txn.link_add")}</Button></div>
      {adding ? <AddLink {...props} onClose={() => { setAdding(false); }} onChanged={() => { setAdding(false); onChanged(); }} /> : null}
    </>
  );
}

/** One link. The engine sends the id of the other line, so its text is read here. */
function Linked({ link, line, actions, filter, onNavigate, onChanged }: LinksProps & { readonly link: TxnLinkView }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const otherId = link.fromId === line.id ? link.toId : link.fromId;
  const other = useLoad(useCallback(() => actions.detail(otherId), [actions, otherId]));
  const [asking, setAsking] = useState(false);
  const removing = useAction(link.id);
  const role = roleOf(link, line.id);
  const text = other.value === null ? t("txn.link_open") : lineWords(other.value, locale);
  const remove = () => {
    removing.run(() => actions.unlink(line.id, link.id), () => {
      setAsking(false);
      toast({ text: t("txn.link_removed") });
      onChanged();
    });
  };
  return (
    <li>
      <span className="lines-main">
        <span>{role === null ? link.linkType : t(ROLES[role])}</span>
        <a href={lineHref(otherId, filter)} onClick={openLink(onNavigate)}>{text}</a>
        <Alert failure={other.failure} onRetry={other.reload} />
      </span>
      <Button variant="quiet" testId={REMOVE} aria-label={t("txn.link_remove_name", { line: text })} onClick={() => { setAsking(true); }}>{t("txn.remove")}</Button>
      {asking ? (
        <Dialog
          title={t("txn.link_remove")}
          description={t("txn.link_remove_text")}
          testId={REMOVING}
          first="cancel"
          busy={removing.busy}
          onClose={() => { setAsking(false); }}
          actions={<Button variant="danger" busy={removing.busy} onClick={remove}>{t("txn.link_remove")}</Button>}
        >
          <p>{text}</p>
          <Alert failure={removing.failure} />
        </Dialog>
      ) : null}
    </li>
  );
}

/** Choose what the other line is, and find it. */
function AddLink({ line, actions, onClose, onChanged }: LinksProps & { readonly onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [role, setRole] = useState<Role | "">("");
  const [chosen, setChosen] = useState("");
  const saving = useAction(line.id);
  const missing = role === "" ? t("txn.link_kind_first") : chosen === "" ? t("txn.link_line_first") : null;
  const save = () => {
    if (role !== "" && chosen !== "") {
      saving.run(() => actions.link(newLink(role, line.id, chosen)), () => {
        toast({ text: t("txn.link_added") });
        onChanged();
      });
    }
  };
  return (
    <Dialog
      title={t("txn.link_add")}
      testId={FORM}
      busy={saving.busy}
      onClose={onClose}
      actions={<Button variant="primary" testId={SAVE} busy={saving.busy} blocked={missing} onClick={save}>{t("txn.link_save")}</Button>}
    >
      <Field label={t("txn.link_kind")}>
        {(control) => (
          <select {...control} data-testid={KIND} value={role} onChange={(event) => { setRole(CHOICES.find((item) => item === event.target.value) ?? ""); }}>
            <option value="">{t("txn.choose")}</option>
            {CHOICES.map((item) => <option key={item} value={item}>{t(ROLES[item])}</option>)}
          </select>
        )}
      </Field>
      <LinePicker
        name={FOUND}
        day={line.valueDate}
        arrange={(rows) => rows.filter((row) => row.id !== line.id)}
        lines={actions.lines}
        chosen={chosen}
        onChoose={setChosen}
      />
      <Alert failure={saving.failure} />
    </Dialog>
  );
}
