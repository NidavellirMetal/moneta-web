import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import type { RulesActions, RuleList } from "../../api/rules.ts";
import { byPriority, mergeOrder, moveId, moveKey, ordered, sameOrder, type RuleRow } from "../../domain/rules.ts";
import { useToast } from "../kit/Toast.tsx";
import { useAction, type Action } from "../remote.ts";

export interface Order {
  /** The rules as they are on the screen. */
  readonly rows: readonly RuleRow[];
  /** The order on the screen is not the one that the engine has. */
  readonly changed: boolean;
  /** What the last move did, for a screen reader. */
  readonly said: string;
  readonly saving: Action;
  readonly move: (rule: RuleRow, delta: -1 | 1) => void;
  /** Alt and an arrow move the rule that has the focus. */
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly reset: () => void;
  readonly save: () => void;
}

/**
 * The order of the rules, which a person changes step by step and saves once.
 * It stays when the rules are read again. The control that has the focus keeps
 * it, although the browser drops the focus of a row that moves.
 */
export function useOrder(list: RuleList, able: boolean, actions: Pick<RulesActions, "reorder">, onSaved: () => void): Order {
  const { t } = useTranslation();
  const toast = useToast();
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const [said, setSaid] = useState("");
  /** The order that was saved last, and the version of the list then. That list has the old order until it is read again. */
  const [saved, setSaved] = useState<{ readonly order: readonly string[] | null; readonly version: number } | null>(null);
  const saving = useAction();
  const held = useRef<Element | null>(null);
  const stored = byPriority(list.items);
  const ids = stored.map((rule) => rule.id);
  const isSaved = saved !== null && draft === saved.order;
  // A list with another version was read after the save, so the engine knows better.
  const over = isSaved && list.version !== saved.version;
  const wanted = draft === null || !able || over ? ids : mergeOrder(draft, stored);
  useLayoutEffect(() => {
    const control = held.current;
    held.current = null;
    if (control instanceof HTMLElement && control.isConnected && control !== document.activeElement) {
      control.focus();
    }
  }, [draft]);
  const move = (rule: RuleRow, delta: -1 | 1) => {
    const next = able ? moveId(wanted, rule.id, delta) : null;
    if (next === null) {
      setSaid(able ? t(delta < 0 ? "rule.is_first" : "rule.is_last", { name: rule.name }) : t("rule.locked"));
      return;
    }
    held.current = document.activeElement;
    setDraft(next);
    setSaid(t("rule.moved", { name: rule.name, place: next.indexOf(rule.id) + 1, count: next.length }));
  };
  const reset = () => {
    setDraft(null);
    setSaved(null);
    setSaid("");
  };
  return {
    rows: ordered(stored, wanted),
    changed: !isSaved && !sameOrder(ids, wanted),
    said,
    saving,
    move,
    onKeyDown: (event) => {
      const delta = moveKey(event.key, event.altKey);
      const id = event.target instanceof Element ? event.target.closest("[data-row]")?.getAttribute("data-row") : null;
      const rule = stored.find((row) => row.id === id);
      if (delta !== null && rule !== undefined) {
        event.preventDefault();
        move(rule, delta);
      }
    },
    reset,
    save: () => {
      saving.run(
        async () => (await actions.reorder(list.version, wanted)) ?? { saved: true },
        () => {
          setSaved({ order: draft, version: list.version });
          setSaid("");
          toast({ text: t("rule.order_saved") });
          onSaved();
        },
        // Somebody else changed the rules, so this order was made for rules that are not there any more.
        (failure) => {
          if (failure.code === "ruleset_changed") {
            reset();
            onSaved();
          }
        },
      );
    },
  };
}
