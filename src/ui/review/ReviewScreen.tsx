import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions, ReviewCatalog } from "../../api/review.ts";
import { heads, reviewBatch, type ReviewCard } from "../../domain/review.ts";
import { TABS, tabHref, tabOf, type Tab } from "../../domain/reviewQueue.ts";
import { ButtonLink } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { useToast } from "../kit/Toast.tsx";
import { Alert, Waiting } from "../Remote.tsx";
import { useAction, type Action } from "../remote.ts";
import { AsideTable } from "./Aside.tsx";
import { putAside, restore, type Desk } from "./decisions.ts";
import { Pending, type Marked } from "./Pending.tsx";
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
  const [first, setFirst] = useState<Tab | null>(null);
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
      <Tabs
        label={t("review.tabs")}
        testId={TAB_LIST}
        current={current}
        items={TABS.map((id) => ({ id, href: tabHref(batch, id), label: tabLabel(t, id, queue.lists[id]) }))}
        onNavigate={onNavigate}
      />
      <List key={current} tab={current} batch={batch} queue={queue} catalog={queue.catalog} actions={actions} writing={writing} onNavigate={onNavigate} />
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
function List({ tab, batch, queue, catalog, actions, writing, onNavigate }: {
  readonly tab: Tab;
  readonly batch: string;
  readonly queue: Queue;
  readonly catalog: ReviewCatalog;
  readonly actions: ReviewActions;
  readonly writing: Action;
  readonly onNavigate: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [changed, setChanged] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const list = queue.lists[tab];
  const desk: Desk = { actions, queue, list, writing, setChanged, setUnsaved };
  const marked: Marked = { changed, unsaved: unsaved && writing.failure !== null };
  if (list.cards.length === 0 && list.pages.end) {
    return <Nothing batch={batch} tab={tab} queue={queue} onNavigate={onNavigate} />;
  }
  const back = (ids: readonly string[]) => {
    restore(actions, queue, writing, ids, () => { toast({ text: t("review.restored") }); });
  };
  if (tab === "aside") {
    return (
      <>
        <Alert testId={NOTICE} failure={writing.failure} />
        <AsideTable caption={t("review.tab_aside")} cards={list.cards} busy={writing.busy} onRestore={back} />
      </>
    );
  }
  const onPutAside = (card: ReviewCard, reason: "duplicate" | "not_ours") => {
    putAside(desk, card, reason, (ids) => {
      toast({ text: t("review.put_aside"), action: { label: t("review.undo"), onAct: () => { back(ids); } } });
    });
  };
  return <Pending tab={tab} list={list} desk={desk} catalog={catalog} marked={marked} onPutAside={onPutAside} />;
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
