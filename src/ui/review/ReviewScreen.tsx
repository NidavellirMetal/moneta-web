import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions, ReviewCatalog } from "../../api/review.ts";
import { heads, reviewBatch, type ReviewCard } from "../../domain/review.ts";
import { labelsOf } from "../../domain/reviewCard.ts";
import type { Change } from "../../domain/reviewMoved.ts";
import { TABS, tabHref, tabOf, type Tab } from "../../domain/reviewQueue.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { useLocale } from "../kit/useLocale.ts";
import { Alert, Waiting } from "../Remote.tsx";
import { useAction, type Action } from "../remote.ts";
import { AsideTable } from "./Aside.tsx";
import { Decided, type Entry } from "./Decided.tsx";
import { putAside, restore, type Desk } from "./decisions.ts";
import { Pending, type Marked } from "./Pending.tsx";
import { Refresh } from "./Refresh.tsx";
import { RuleOffer, useOffers, type Offers } from "./RuleOffer.tsx";
import { useQueue, type Queue, type QueueList } from "./useQueue.ts";

const RELOAD_ERROR = "review-reload-error";
const RELOAD_RETRY = "review-reload-retry";
const TAB_LIST = "review-tabs";
const NOTICE = "review-notice";
const EMPTY = "review-empty";
const NEXT_LIST = "review-next-list";
const IMPORT = "review-import";

const REVIEW = "review";

/** Pending imported lines. Confirm is the only action that registers one. */
export function ReviewScreen({ path, actions, onNavigate }: {
  readonly path: string;
  readonly actions: ReviewActions;
  readonly onNavigate: (path: string) => void;
}) {
  const batch = reviewBatch(path);
  return <Inbox key={batch} batch={batch} tab={tabOf(path)} actions={actions} onNavigate={onNavigate} />;
}

function Inbox({ batch, tab, actions, onNavigate }: {
  readonly batch: string;
  readonly tab: Tab | null;
  readonly actions: ReviewActions;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const queue = useQueue(actions, batch);
  const writing = useAction(batch);
  const reading = useAction(batch);
  const [first, setFirst] = useState<Tab | null>(null);
  const [entries, setEntries] = useState<readonly Entry[]>([]);
  const [rules, setRules] = useState(0);
  const offers = useOffers(actions.original);
  if (first === null && queue.catalog !== null) {
    setFirst(firstTab(queue.lists));
  }
  if (queue.catalog === null || first === null) {
    return <Waiting prefix={REVIEW} what={t("review.what")} failure={queue.failure} onRetry={queue.retry} />;
  }
  const current = tab ?? first;
  return (
    <section data-testid="review-inbox">
      <Alert testId={RELOAD_ERROR} retryTestId={RELOAD_RETRY} what={t("review.what")} failure={queue.failure} onRetry={queue.retry} />
      <Refresh
        key={rules}
        actions={actions}
        batch={batch}
        onDone={() => {
          if (!queue.drafted) {
            queue.refresh();
          }
          return !queue.drafted;
        }}
        onRead={queue.refresh}
      />
      <Tabs
        label={t("review.tabs")}
        testId={TAB_LIST}
        current={current}
        items={TABS.map((id) => ({ id, href: tabHref(batch, id), label: tabLabel(t, id, queue.lists[id]) }))}
        onNavigate={onNavigate}
      />
      <List key={current} tab={current} batch={batch} queue={queue} catalog={queue.catalog} actions={actions} writing={writing} reading={reading} offers={offers} entries={entries} setEntries={setEntries} onRule={() => { queue.refresh(); setRules(rules + 1); }} onNavigate={onNavigate} />
    </section>
  );
}

/** The first list that has a line, in the order they are worked through. */
function firstTab(lists: Readonly<Record<Tab, QueueList>>): Tab {
  return TABS.find((tab) => lists[tab].cards.length > 0) ?? "high";
}

/** The name of a list with what is loaded of it. A plus says there is more. */
function tabLabel(t: (key: "review.tab_high" | "review.tab_decide" | "review.tab_aside") => string, tab: Tab, list: QueueList): string {
  const count = heads(list.cards).length;
  return `${t(`review.tab_${tab}`)} (${String(count)}${list.pages.end ? "" : "+"})`;
}

/** One list, keyed by its tab, so that what was ticked or marked stays with it. */
function List({ tab, batch, queue, catalog, actions, writing, reading, offers, entries, setEntries, onRule, onNavigate }: {
  readonly tab: Tab;
  readonly batch: string;
  readonly queue: Queue;
  readonly catalog: ReviewCatalog;
  readonly actions: ReviewActions;
  readonly writing: Action;
  readonly reading: Action;
  readonly offers: Offers;
  readonly entries: readonly Entry[];
  readonly setEntries: (change: (entries: readonly Entry[]) => readonly Entry[]) => void;
  /** A new rule changes the lines that wait, a moment later. */
  readonly onRule: () => void;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const locale = useLocale();
  const [changed, setChanged] = useState<Change | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const list = queue.lists[tab];
  const read = useCallback((cursor: string | null) => actions.page(batch, tab, cursor), [actions, batch, tab]);
  const sayDecided = () => { toast({ text: t("review.already_decided") }); };
  const desk: Desk = { actions, queue, list, read, writing, reading, setChanged, setUnsaved, sayDecided };
  const marked: Marked = { changed, unsaved: unsaved && writing.failure !== null };
  const empty = list.cards.length === 0 && list.pages.end ? <Nothing batch={batch} tab={tab} queue={queue} onNavigate={onNavigate} /> : null;
  const back = (ids: readonly string[]) => {
    restore(actions, queue, writing, ids, (moved) => { setEntries((current) => withoutRows(current, moved)); }, () => { toast({ text: t("review.restored") }); });
  };
  if (tab === "aside") {
    return (
      <>
        <Alert testId={NOTICE} failure={writing.failure} />
        {empty ?? <AsideTable caption={t("review.tab_aside")} list={list} busy={writing.busy} onRestore={back} />}
      </>
    );
  }
  const log = (entry: Entry) => { setEntries((current) => [entry, ...current.filter((item) => item.id !== entry.id)]); };
  const onPutAside = (card: ReviewCard, reason: "duplicate" | "not_ours") => {
    putAside(desk, card, reason, (ids) => {
      const why = reason === "duplicate" ? t("review.reason_duplicate") : t("review.reason_not_ours");
      log({ id: card.id, name: card.description, labels: why, txnId: null, aside: ids });
      toast({ text: t("review.put_aside"), action: { label: t("review.undo"), onAct: () => { back(ids); } } });
    });
  };
  const onConfirmed = (card: ReviewCard, txnIds: readonly string[]) => {
    const labels = labelsOf(card, catalog.scopes, catalog.categories, locale);
    const txnId = txnIds[0] ?? null;
    log({ id: card.id, name: card.description, labels, txnId, aside: [] });
    offers.note(list.pages.rows?.find((row) => row.id === card.id), card, txnIds);
    toast({
      text: t("review.registered_as", { label: labels }),
      action: txnId === null ? undefined : { label: t("review.change"), onAct: () => { onNavigate(`/transactions/${txnId}`); } },
    });
  };
  const onRegistered = (purchases: readonly ReviewCard[], lines: number) => {
    for (const card of purchases) {
      log({ id: card.id, name: card.description, labels: labelsOf(card, catalog.scopes, catalog.categories, locale), txnId: null, aside: [] });
    }
    toast({ text: t("review.registered_count", { count: lines }) });
    focusTab(tabHref(batch, tab === "high" ? "decide" : "aside"));
  };
  const onUndo = () => {
    const last = entries.find((entry) => entry.aside.length > 0);
    if (last !== undefined) {
      back(last.aside);
    }
  };
  const decided = <Decided entries={entries} onRestore={(entry) => { back(entry.aside); }} onNavigate={onNavigate} />;
  const offer = <RuleOffer offers={offers} actions={actions} catalog={catalog} onSaved={onRule} onNavigate={onNavigate} />;
  if (empty !== null) {
    return (
      <>
        <Alert testId={NOTICE} failure={writing.failure} />
        {empty}
        {offer}
        {decided}
      </>
    );
  }
  return (
    <Pending
      tab={tab}
      list={list}
      desk={desk}
      catalog={catalog}
      marked={marked}
      decided={decided}
      onPutAside={onPutAside}
      onConfirmed={onConfirmed}
      onRegistered={onRegistered}
      below={offer}
      onUndo={onUndo}
      onNavigate={onNavigate}
    />
  );
}

/** The entries once these rows are back. One that has nothing left to restore leaves the list. */
function withoutRows(entries: readonly Entry[], moved: readonly string[]): readonly Entry[] {
  return entries.flatMap((entry) => {
    const aside = entry.aside.filter((id) => !moved.includes(id));
    return aside.length === 0 && entry.aside.length > 0 ? [] : [{ ...entry, aside }];
  });
}

/** Move the focus to a tab, after the dialog gave it back to its button. */
function focusTab(href: string): void {
  setTimeout(() => {
    document.querySelector<HTMLElement>(`[data-testid='${TAB_LIST}'] a[href='${href}']`)?.focus();
  }, 0);
}

/** An empty list. With nothing left to decide the way on is the import. */
function Nothing({ batch, tab, queue, onNavigate }: {
  readonly batch: string;
  readonly tab: Tab;
  readonly queue: Queue;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const next = TABS.find((id) => id !== tab && id !== "aside" && queue.lists[id].cards.length > 0);
  if (next !== undefined) {
    return (
      <EmptyState
        testId={EMPTY}
        text={t("review.nothing_here")}
        action={<ButtonLink testId={NEXT_LIST} href={tabHref(batch, next)} onNavigate={onNavigate}>{t(`review.tab_${next}`)}</ButtonLink>}
      />
    );
  }
  return (
    <EmptyState
      testId={EMPTY}
      text={t(tab === "aside" ? "review.nothing_here" : "review.empty")}
      action={<ButtonLink testId={IMPORT} href="/import" onNavigate={onNavigate}>{t("review.import")}</ButtonLink>}
    />
  );
}
