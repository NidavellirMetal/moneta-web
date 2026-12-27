import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ReviewActions } from "../../api/review.ts";
import { isFailure } from "../../api/outcome.ts";
import { Button } from "../kit/Button.tsx";
import { Notice } from "../kit/Notice.tsx";

const NOTE = "review-refresh";
const READ = "review-refresh-read";

/** How often the engine is asked, and how many times before the person has to ask. */
const EVERY_MS = 2000;
const TURNS = 30;

type Phase = "idle" | "waiting" | "late" | "done";

/**
 * Says that the engine is working out proposals, which it does after an import
 * and after it learns. `onDone` reads the rows again and returns true, or
 * returns false when the person has edits on the screen. Then a button reads them.
 */
export function Refresh({ actions, batch, onDone, onRead }: {
  readonly actions: Pick<ReviewActions, "refreshing">;
  readonly batch: string;
  readonly onDone: () => boolean;
  readonly onRead: () => void;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(onDone);
  useLayoutEffect(() => {
    latest.current = onDone;
  }, [onDone]);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async (turn: number) => {
      const found = await actions.refreshing(batch);
      if (!live) {
        return;
      }
      const next = phaseOf(isFailure(found) ? null : found.waiting, turn);
      setPhase(next === "done" && latest.current() ? "idle" : next);
      if (next === "waiting") {
        timer = setTimeout(() => { void ask(turn + 1); }, EVERY_MS);
      }
    };
    void ask(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [actions, batch, attempt]);
  const texts = { idle: null, waiting: t("review.calculating"), late: t("review.calculating_late"), done: t("review.recalculated") };
  return (
    <Notice
      tone="info"
      testId={NOTE}
      action={phase === "waiting" ? null : (
        <Button
          testId={READ}
          onClick={() => {
            setPhase("idle");
            setAttempt(attempt + 1);
            onRead();
          }}
        >
          {t("review.refresh")}
        </Button>
      )}
    >
      {texts[phase]}
    </Notice>
  );
}

/** Nobody asked for the first question, so a failure is only told to a person who was waiting. */
function phaseOf(waiting: boolean | null, turn: number): Phase {
  if (waiting === true) {
    return turn < TURNS ? "waiting" : "late";
  }
  if (turn === 0) {
    return "idle";
  }
  return waiting === null ? "late" : "done";
}
