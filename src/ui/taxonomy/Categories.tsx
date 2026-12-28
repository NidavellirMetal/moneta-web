import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { TaxonomyActions, TaxonomyTree } from "../../api/taxonomy.ts";
import { categorySeries } from "../../domain/dashSeries.ts";
import { inOrder, missingEnglish, type TaxCategory, type TaxSubcategory } from "../../domain/taxonomy.ts";
import { labelText } from "../../domain/txnRead.ts";
import { Swatch } from "../charts/ChartFrame.tsx";
import { Badge } from "../kit/Badge.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { CheckField } from "../kit/Inputs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { useAction, useLoad } from "../remote.ts";
import { Alert, Reloaded, Waiting } from "../Remote.tsx";
import { CategoryDialog } from "./CategoryDialog.tsx";
import { ArchiveDialog } from "./ArchiveDialog.tsx";
import { MergeDialog } from "./MergeDialog.tsx";
import { SubcategoryDialog } from "./SubcategoryDialog.tsx";
import { useNames } from "./useNames.ts";

const PREFIX = "tax";
const LIST = "tax-list";
const NEW = "tax-new";
const EMPTY = "tax-empty";
const MISSING = "tax-missing";
const RESTORE_FAILED = "tax-restore-error";

/** What is open over the page. */
type Open =
  | { readonly kind: "category"; readonly category: TaxCategory | null }
  | { readonly kind: "subcategory"; readonly category: TaxCategory; readonly row: TaxSubcategory | null }
  | { readonly kind: "archive"; readonly category: TaxCategory; readonly row: TaxSubcategory | null }
  | { readonly kind: "merge"; readonly row: TaxSubcategory };

/** Every category with its subcategories. The order is also the order of the colours in the charts. */
export function Categories({ actions }: { readonly actions: TaxonomyActions }) {
  const { t } = useTranslation();
  const loaded = useLoad(useCallback(() => actions.tree(), [actions]));
  const what = t("tax.what");
  if (loaded.value === null) {
    return <Waiting prefix={PREFIX} what={what} failure={loaded.failure} onRetry={loaded.reload} />;
  }
  return (
    <>
      <Reloaded prefix={PREFIX} what={what} load={loaded} />
      <Tree tree={loaded.value} actions={actions} onChanged={loaded.reload} />
    </>
  );
}

function Tree({ tree, actions, onChanged }: { readonly tree: TaxonomyTree; readonly actions: TaxonomyActions; readonly onChanged: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const restoring = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const under = (id: string) => tree.subcategories.filter((row) => row.categoryId === id);
  const lacks = (category: TaxCategory) => [category, ...under(category.id)].some((row) => missingEnglish(row.label));
  const shown = inOrder(tree.categories).filter((category) => !onlyMissing || lacks(category));
  const slots = new Map(categorySeries([], tree.categories, "pt-PT").map(({ code, slot }) => [code, slot]));
  const restore = (category: TaxCategory, row: TaxSubcategory | null) => {
    restoring.run(() => row === null ? actions.keepCategory(category.id, true, false) : actions.keepSubcategory(row, true, false), () => {
      onChanged();
      toast({ text: t("tax.restored") });
    });
  };
  return (
    <>
      <p className="muted">{t("tax.text")}</p>
      <div className="filter-fields">
        <Button variant="primary" testId={NEW} onClick={() => { setOpen({ kind: "category", category: null }); }}>{t("tax.new")}</Button>
        <CheckField label={t("tax.missing")} testId={MISSING} checked={onlyMissing} onChange={setOnlyMissing} />
      </div>
      <Alert testId={RESTORE_FAILED} failure={restoring.failure} />
      {shown.length === 0 ? <EmptyState testId={EMPTY} text={onlyMissing ? t("tax.none_missing") : t("tax.none")} /> : (
        <ul className="lines card" aria-label={t("tax.categories")} data-testid={LIST}>
          {shown.map((category) => (
            <Category key={category.id} category={category} rows={under(category.id)} slot={slots.get(category.code)} onOpen={setOpen} onRestore={restore} />
          ))}
        </ul>
      )}
      <Over open={open} tree={tree} actions={actions} onChanged={onChanged} onClose={() => { setOpen(null); }} />
    </>
  );
}

interface RowProps {
  readonly category: TaxCategory;
  readonly onOpen: (open: Open) => void;
  readonly onRestore: (category: TaxCategory, row: TaxSubcategory | null) => void;
}

function Category({ category, rows, slot, onOpen, onRestore }: RowProps & {
  readonly rows: readonly TaxSubcategory[];
  /** Absent for a category that is no expense, because no chart draws it. */
  readonly slot: number | null | undefined;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { kinds, budgets } = useNames();
  const name = labelText(category.label, locale);
  return (
    <li>
      {slot === undefined ? null : <Swatch entry={{ code: category.code, label: name, slot }} />}
      <Name
        name={name}
        code={category.code}
        facts={[kinds[category.kind], ...(category.budget === "none" ? [] : [budgets[category.budget]]), t("tax.place", { sort: category.sort })]}
        archived={!category.active}
        english={!missingEnglish(category.label)}
      />
      <span className="lines-acts">
        <Button aria-label={t("tax.edit_name", { name })} onClick={() => { onOpen({ kind: "category", category }); }}>{t("tax.edit")}</Button>
        <Keep
          name={name}
          active={category.active}
          onArchive={() => { onOpen({ kind: "archive", category, row: null }); }}
          onRestore={() => { onRestore(category, null); }}
        />
      </span>
      <details className="lines-more tax-under">
        <summary>{t("tax.subcategories", { count: rows.length })}</summary>
        <ul className="lines" aria-label={t("tax.subcategories_of", { name })}>
          {rows.map((row) => <Subcategory key={row.id} category={category} row={row} alone={rows.length < 2} onOpen={onOpen} onRestore={onRestore} />)}
        </ul>
        <Button aria-label={t("tax.new_sub_in", { name })} onClick={() => { onOpen({ kind: "subcategory", category, row: null }); }}>{t("tax.new_sub")}</Button>
      </details>
    </li>
  );
}

function Subcategory({ category, row, alone, onOpen, onRestore }: RowProps & { readonly row: TaxSubcategory; readonly alone: boolean }) {
  const { t } = useTranslation();
  const name = labelText(row.label, useLocale());
  return (
    <li>
      <Name name={name} code={row.code} facts={[]} archived={!row.active} english={!missingEnglish(row.label)} />
      <span className="lines-acts">
        <Button variant="quiet" aria-label={t("tax.edit_name", { name })} onClick={() => { onOpen({ kind: "subcategory", category, row }); }}>{t("tax.edit")}</Button>
        {alone ? null : <Button variant="quiet" aria-label={t("tax.merge_name", { name })} onClick={() => { onOpen({ kind: "merge", row }); }}>{t("tax.merge")}</Button>}
        <Keep
          name={name}
          active={row.active}
          onArchive={() => { onOpen({ kind: "archive", category, row }); }}
          onRestore={() => { onRestore(category, row); }}
        />
      </span>
    </li>
  );
}

function Name({ name, code, facts, archived, english }: {
  readonly name: string;
  readonly code: string;
  readonly facts: readonly string[];
  readonly archived: boolean;
  readonly english: boolean;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <>
      <span className="lines-main">
        <span>{name}</span>
        <span className="muted">{[code, ...facts].join(" · ")}</span>
      </span>
      {archived ? <Badge>{t("tax.archived")}</Badge> : null}
      {english ? null : <Badge tone="warn">{t("tax.no_english")}</Badge>}
    </>
  );
}

function Keep({ name, active, onArchive, onRestore }: {
  readonly name: string;
  readonly active: boolean;
  readonly onArchive: () => void;
  readonly onRestore: () => void;
}) {
  const { t } = useTranslation();
  return active
    ? <Button variant="quiet" aria-label={t("tax.archive_name", { name })} onClick={onArchive}>{t("tax.archive")}</Button>
    : <Button variant="quiet" aria-label={t("tax.restore_name", { name })} onClick={onRestore}>{t("tax.restore")}</Button>;
}

function Over({ open, tree, actions, onChanged, onClose }: {
  readonly open: Open | null;
  readonly tree: TaxonomyTree;
  readonly actions: TaxonomyActions;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}) {
  const shared = { tree, actions, onSaved: onChanged, onClose };
  switch (open?.kind) {
    case "category": return <CategoryDialog category={open.category} {...shared} />;
    case "subcategory": return <SubcategoryDialog category={open.category} row={open.row} {...shared} />;
    case "archive": return <ArchiveDialog category={open.category} row={open.row} {...shared} />;
    case "merge": return <MergeDialog row={open.row} {...shared} />;
    case undefined: return null;
  }
}
