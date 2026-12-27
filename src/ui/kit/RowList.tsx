import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { Failure } from "../../api/outcome.ts";
import { groupRows, selectRange, type RowGroup } from "../../domain/rowModel.ts";
import { Alert } from "../Remote.tsx";
import { Button } from "./Button.tsx";
import { openLink } from "./links.ts";
import type { RowFace, Selection } from "./look.ts";

/** Lines of data on a phone. Each line is one link, or a block without one. */
export function RowList<Row>({ label, rows, rowId, face, rowHref, onNavigate, groupBy, focusRow, selection, testId }: {
  readonly label: string;
  readonly rows: readonly Row[];
  readonly rowId: (row: Row) => string;
  readonly face: (row: Row) => RowFace;
  readonly rowHref?: ((row: Row) => string) | undefined;
  readonly onNavigate?: ((path: string) => void) | undefined;
  /** A heading above the lines that share this label, such as the day. */
  readonly groupBy?: ((row: Row) => string) | undefined;
  /** Give `added` of `usePages`, and the focus goes to the first new line. */
  readonly focusRow?: number | null | undefined;
  /** With it, a line is a box to tick and not a link. */
  readonly selection?: Selection<Row> | undefined;
  readonly testId?: string | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  const index = focusRow ?? null;
  useEffect(() => {
    if (index !== null) {
      box.current?.querySelectorAll<HTMLElement>("[data-row]")[index]?.focus();
    }
  }, [index]);
  const groups = groupBy === undefined ? [{ label: "", rows }] : groupRows(rows, groupBy);
  const go = onNavigate ?? (() => undefined);
  return (
    <div ref={box} className="rows" role="group" aria-label={label} data-testid={testId}>
      {groups.map((group, at) => (
        <Lines key={`${group.label}-${String(at)}`} group={group} label={label} rowId={rowId} face={face} rowHref={rowHref} onNavigate={go} selection={selection} />
      ))}
    </div>
  );
}

function Lines<Row>({ group, label, rowId, face, rowHref, onNavigate, selection }: {
  readonly group: RowGroup<Row>;
  readonly label: string;
  readonly rowId: (row: Row) => string;
  readonly face: (row: Row) => RowFace;
  readonly rowHref: ((row: Row) => string) | undefined;
  readonly onNavigate: (path: string) => void;
  readonly selection: Selection<Row> | undefined;
}) {
  const id = useId();
  const titled = group.label !== "";
  return (
    <>
      {titled ? <p id={id} className="rows-group">{group.label}</p> : null}
      <ul aria-label={titled ? undefined : label} aria-labelledby={titled ? id : undefined}>
        {group.rows.map((row) => (
          <li key={rowId(row)}>
            {selection === undefined
              ? <Line id={rowId(row)} face={face(row)} href={rowHref?.(row)} onNavigate={onNavigate} />
              : <Tick row={row} id={rowId(row)} face={face(row)} selection={selection} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Line({ id, face, href, onNavigate }: {
  readonly id: string;
  readonly face: RowFace;
  readonly href: string | undefined;
  readonly onNavigate: (path: string) => void;
}) {
  return href === undefined
    ? <div className="row" data-row={id} tabIndex={-1}><Face face={face} /></div>
    : <a className="row" data-row={id} href={href} onClick={openLink(onNavigate)}><Face face={face} /></a>;
}

/** The whole line is the label of its box. */
function Tick<Row>({ row, id, face, selection }: {
  readonly row: Row;
  readonly id: string;
  readonly face: RowFace;
  readonly selection: Selection<Row>;
}) {
  return (
    <label className="row row-tick">
      <input
        type="checkbox"
        data-row={id}
        aria-label={selection.label(row)}
        checked={selection.selected.has(id)}
        disabled={selection.can?.(row) === false}
        onChange={(event) => { selection.onChange(selectRange([id], selection.selected, null, id, event.target.checked)); }}
      />
      <Face face={face} />
    </label>
  );
}

function Face({ face }: { readonly face: RowFace }) {
  return (
    <>
      <span className="row-title">{face.title}</span>
      {face.end === undefined ? null : <span className="row-end">{face.end}</span>}
      {face.detail === undefined ? null : <span className="row-detail">{face.detail}</span>}
    </>
  );
}

/** Under a table or a list: how much is loaded, and the button for more. Give it what `usePages` returns. */
export function LoadMore({ count, end, busy, failure, testId, onMore }: {
  readonly count: number;
  readonly end: boolean;
  readonly busy: boolean;
  readonly failure: Failure | null;
  readonly testId?: string | undefined;
  readonly onMore: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="load-more" data-testid={testId}>
      <p role="status">
        <span>{t("kit.rows.loaded", { count })}</span>
        {end ? <span>{t("kit.rows.end")}</span> : null}
      </p>
      {end ? null : <Button busy={busy} onClick={onMore}>{t("kit.rows.more")}</Button>}
      <Alert failure={failure} />
    </div>
  );
}
