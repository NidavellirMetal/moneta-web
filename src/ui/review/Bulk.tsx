import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewCatalog } from "../../api/review.ts";
import { refused, type Failure } from "../../api/outcome.ts";
import { sameSummary, summarize, type AttestationSummary } from "../../domain/attestation.ts";
import { chosenCards, groupIds, heads, selectionReady, type ReviewCard } from "../../domain/review.ts";
import { needsThought, selectList, type Grouping } from "../../domain/reviewQueue.ts";
import { AttestDialog } from "../AttestDialog.tsx";
import { Button } from "../kit/Button.tsx";
import { ToggleGroup } from "../kit/Tabs.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert } from "../Remote.tsx";
import { confirmSelection, refresh, type Desk, type Moved } from "./decisions.ts";
import { editLabels } from "./edit.ts";
import { ReviewTable } from "./Table.tsx";
import type { QueueList } from "./useQueue.ts";

const NOTICE = "review-notice";
const READ_ERROR = "review-read-error";
const SELECT_LIST = "review-select-list";
const GROUP = "review-group";
const CONFIRM_SELECTED = "review-confirm-selected";

/** The table with what confirms many lines at once. */
export function Bulk({ list, desk, catalog, changed, unsaved, caption, selected, onSelect, onDecide, onRegistered }: {
  readonly list: QueueList;
  readonly desk: Desk;
  readonly catalog: ReviewCatalog;
  readonly changed: boolean;
  readonly unsaved: boolean;
  readonly caption: string;
  readonly selected: ReadonlySet<string>;
  readonly onSelect: (selected: ReadonlySet<string>) => void;
  readonly onDecide: (id: string) => void;
  /** The purchases that one confirmation registered. */
  readonly onRegistered: (heads: readonly ReviewCard[], lines: number) => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [grouping, setGrouping] = useState<Grouping>("label");
  const [opened, setOpened] = useState<AttestationSummary | null>(null);
  const [moved, setMoved] = useState(0);
  const eligible = (row: ReviewCard) => !needsThought(row, list.stored);
  const ids = new Set([...selected].flatMap((id) => groupIds(list.cards, id)));
  const rows = chosenCards(list.cards, ids);
  const current = summarize(rows, catalog.scopes);
  const selectable = selectList(list.cards, eligible);
  /** Counted in lines, as the confirm button counts them. */
  const offered = [...selectable].flatMap((id) => groupIds(list.cards, id)).length;
  const untick = (lost: Moved) => {
    const out = new Set([...lost.changed, ...lost.gone].flatMap((id) => groupIds(list.cards, id)));
    onSelect(new Set([...selected].filter((id) => !out.has(id))));
    setMoved(lost.changed.length + lost.gone.length);
  };
  const openDialog = () => {
    setMoved(0);
    refresh(desk, rows.map((row) => row.id), (lost) => {
      if (lost.changed.length + lost.gone.length > 0) {
        untick(lost);
      } else if (current === null) {
        desk.writing.fail(refused(422, "scope_required"));
      } else {
        setOpened(current);
      }
    });
  };
  const confirm = () => {
    if (current !== null && opened !== null && sameSummary(current, opened)) {
      confirmSelection(desk, rows, current, {
        done: () => {
          onSelect(new Set());
          setOpened(null);
          onRegistered(heads(rows), rows.length);
        },
        close: () => { setOpened(null); },
        dismiss: () => { setOpened(null); },
        moved: untick,
      });
    }
  };
  return (
    <>
      <div className="review-bar">
        <Button testId={SELECT_LIST} onClick={() => { onSelect(selectable); }}>
          {t("review.select_list", { count: offered })}
        </Button>
        <ToggleGroup
          label={t("review.group_by")}
          testId={GROUP}
          value={grouping}
          items={[{ id: "label", label: t("review.group_label") }, { id: "date", label: t("review.group_date") }]}
          onChange={setGrouping}
        />
        <Button
          variant="primary"
          testId={CONFIRM_SELECTED}
          busy={desk.reading.busy}
          blocked={selectionReady(list.cards, ids) ? null : t("review.select_first")}
          onClick={openDialog}
        >
          {t("review.confirm_selected", { count: rows.length })}
        </Button>
      </div>
      <Notices failure={desk.writing.failure} read={desk.reading.failure} changed={changed} unsaved={unsaved} moved={moved} />
      <ReviewTable
        caption={caption}
        list={list}
        catalog={catalog}
        grouping={grouping}
        selected={selected}
        busy={desk.writing.busy}
        onSelect={onSelect}
        onEdit={(card, field, code) => {
          editLabels(desk, card, { [field]: code });
          onSelect(new Set([...selected].filter((id) => !groupIds(list.cards, card.id).includes(id))));
        }}
        onDecide={onDecide}
      />
      {opened === null ? null : (
        <AttestDialog
          summary={opened}
          cards={rows}
          scopes={catalog.scopes}
          locale={locale}
          stale={current === null || !sameSummary(current, opened)}
          busy={desk.writing.busy}
          failure={desk.writing.failure}
          onCancel={() => { setOpened(null); }}
          onConfirm={confirm}
        />
      )}
    </>
  );
}

function Notices({ failure, read, changed, unsaved, moved }: {
  readonly failure: Failure | null;
  readonly read: Failure | null;
  readonly changed: boolean;
  readonly unsaved: boolean;
  readonly moved: number;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Alert testId={NOTICE} failure={failure} />
      <Alert testId={READ_ERROR} failure={read} />
      {unsaved ? <p data-testid="review-unsaved">{t("review.unsaved")}</p> : null}
      {changed ? <p data-testid="review-changed">{t("review.changed")}</p> : null}
      {moved > 0 ? <p role="status" data-testid="review-rows-moved">{t("review.rows_moved", { count: moved })}</p> : null}
    </>
  );
}
