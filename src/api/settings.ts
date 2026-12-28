import type { Client } from "openapi-fetch";

import { jobState, type JobState } from "../domain/job.ts";
import { incomeBody, readClassifier, readIncomes, type Classifier, type ExportQuery, type Income } from "../domain/settings.ts";
import { failureOf, isFailure, outcome, parsed, type Failure } from "./outcome.ts";
import type { paths } from "../generated/schema.ts";

/** What the settings page asks the engine to do. None of it changes a line. */
export interface SettingsActions {
  /** It ends every session of the person, this one too. */
  readonly changePassword: (current: string, next: string) => Promise<Failure | null>;
  readonly incomes: () => Promise<readonly Income[] | Failure>;
  /** The list takes the place of the one that is kept. */
  readonly saveIncomes: (incomes: readonly Income[]) => Promise<Failure | null>;
  /** The bytes as the engine sent them. Read as a text, they would lose their byte order mark. */
  readonly exportCsv: (query: ExportQuery) => Promise<{ readonly file: Blob } | Failure>;
  /** `active` is null until the engine has learned from enough lines. */
  readonly classifier: () => Promise<{ readonly active: Classifier | null } | Failure>;
  readonly retrain: () => Promise<{ readonly jobId: string } | Failure>;
  readonly job: (id: string) => Promise<{ readonly state: JobState } | Failure>;
}

export function settingsActions(api: Client<paths>): SettingsActions {
  return {
    changePassword: async (current, next) => failureOf(await outcome(api.POST("/api/v1/auth/password", { body: { current_password: current, new_password: next } }))),
    incomes: async () => parsed(await outcome(api.GET("/api/v1/settings/reference-income")), readIncomes),
    saveIncomes: async (incomes) => failureOf(await outcome(api.PUT("/api/v1/settings/reference-income", { body: { items: incomes.map(incomeBody) } }))),
    exportCsv: async (query) => {
      const sent = await outcome(api.GET("/api/v1/exports/transactions.csv", { params: { query }, parseAs: "blob" }));
      return isFailure(sent) ? sent : { file: fileOf(sent.data) };
    },
    classifier: () => loadClassifier(api),
    retrain: async () => {
      const sent = await outcome(api.POST("/api/v1/model:retrain"));
      return isFailure(sent) ? sent : { jobId: sent.data.id };
    },
    job: async (id) => {
      const sent = await outcome(api.GET("/api/v1/jobs/{job_id}", { params: { path: { job_id: id } } }));
      return isFailure(sent) ? sent : { state: jobState(sent.data.status) };
    },
  };
}

/** An answer without a body has no data, whatever its type says. */
function fileOf(data: unknown): Blob {
  return data instanceof Blob ? data : new Blob([]);
}

async function loadClassifier(api: Client<paths>): Promise<{ readonly active: Classifier | null } | Failure> {
  const sent = await outcome(api.GET("/api/v1/model"));
  if (isFailure(sent) && sent.code === "not_found") {
    return { active: null };
  }
  const active = parsed(sent, readClassifier);
  return isFailure(active) ? active : { active };
}
