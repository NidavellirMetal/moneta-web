/** `waiting` is also a job that runs, or that is tried again after a failure. `dead` is one that the engine gave up on. */
export type JobState = "waiting" | "done" | "dead";

export function jobState(status: string): JobState {
  if (status === "done") {
    return "done";
  }
  return status === "dead" ? "dead" : "waiting";
}
