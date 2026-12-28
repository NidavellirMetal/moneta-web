import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { isFailure, type Failure } from "../api/outcome.ts";
import type { JobState } from "../domain/job.ts";

/** How often the engine is asked, and how many times before the person has to ask. */
const EVERY_MS = 2000;
const TURNS = 30;

/** `late` is a job that still runs after a minute, and `dead` one that the engine gave up on. */
export type JobPhase = "idle" | "waiting" | "late" | "done" | "dead";

interface JobReader {
  readonly job: (id: string) => Promise<{ readonly state: JobState } | Failure>;
}

/** Follow one job of the engine at a time, or begin with `first`. `onDone` runs once, when it is done. */
export function useJob(actions: JobReader, onDone: () => void, first: string | null = null): {
  readonly phase: JobPhase;
  readonly follow: (id: string) => void;
  /** Ask for another minute. */
  readonly again: () => void;
} {
  const [job, setJob] = useState<{ readonly id: string } | null>(first === null ? null : { id: first });
  const [phase, setPhase] = useState<JobPhase>(first === null ? "idle" : "waiting");
  const latest = useRef(onDone);
  useLayoutEffect(() => {
    latest.current = onDone;
  }, [onDone]);
  useEffect(() => {
    if (job === null) {
      return undefined;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async (turn: number) => {
      const found = await actions.job(job.id);
      if (!live) {
        return;
      }
      // A question that got no answer says nothing about the job, so it counts as waiting.
      const state = isFailure(found) ? "waiting" : found.state;
      if (state === "waiting" && turn < TURNS) {
        timer = setTimeout(() => { void ask(turn + 1); }, EVERY_MS);
        return;
      }
      setPhase(state === "waiting" ? "late" : state);
      if (state === "done") {
        latest.current();
      }
    };
    void ask(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [actions, job]);
  const follow = (id: string) => {
    setPhase("waiting");
    setJob({ id });
  };
  return { phase, follow, again: () => { follow(job?.id ?? ""); } };
}
