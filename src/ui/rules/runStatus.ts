import type { BadgeTone } from "../kit/look.ts";

const STATUS = {
  previewed: { key: "run.previewed", tone: "info" },
  applying: { key: "run.applying", tone: "info" },
  applied: { key: "run.applied", tone: "ok" },
  reverted: { key: "run.reverted", tone: "neutral" },
  stale: { key: "run.stale_status", tone: "warn" },
  failed: { key: "run.failed", tone: "danger" },
} as const satisfies Readonly<Record<string, { readonly key: string; readonly tone: BadgeTone }>>;

const OTHER = { key: "run.other", tone: "neutral" } as const;

type Status = keyof typeof STATUS;

function isStatus(value: string): value is Status {
  return Object.hasOwn(STATUS, value);
}

/** The text and the colour of what a run did. */
export function statusLook(status: string): (typeof STATUS)[Status] | typeof OTHER {
  return isStatus(status) ? STATUS[status] : OTHER;
}

/** A run that stopped in the middle can go on, as the engine writes only what is left. */
export function canApply(status: string): boolean {
  return status === "previewed" || status === "failed";
}

/** A run that stopped in the middle can have written some lines. */
export function canUndo(status: string): boolean {
  return status === "applied" || status === "failed";
}
