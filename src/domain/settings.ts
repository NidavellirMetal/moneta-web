import { listed, num, record, text } from "./json.ts";

export const SETTINGS_TABS = ["profile", "inputs", "classifier"] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number];

/** The lengths of a password that the engine takes. */
export const PASSWORD = { least: 12, most: 200 } as const;

/** What a year of the household is compared with, from a day until the next one. */
export interface Income {
  readonly label: string;
  readonly monthlyMinor: number;
  /** How many months are paid in a year. Fourteen is usual in Portugal. */
  readonly months: number;
  readonly from: string;
}

export interface IncomeBody {
  readonly label: string;
  readonly monthly_minor: number;
  readonly months_per_year: number;
  readonly valid_from: string;
}

/** The classifier that proposes labels. A share is in basis points, and null when it was not measured. */
export interface Classifier {
  readonly version: string;
  readonly trainedAt: string;
  readonly samples: number;
  readonly shares: Readonly<Record<ShareKey, number | null>>;
}

const SHARE_FIELD = { scope: "scope_top1", label: "label_top1", three: "label_top3" } as const;

export type ShareKey = keyof typeof SHARE_FIELD;

export interface ExportQuery {
  readonly from: string;
  readonly to: string;
  readonly lang: "pt-PT" | "en";
  readonly dialect: "rfc4180" | "excel-pt";
}

export function settingsTab(path: string): SettingsTab {
  const bare = path.split("?")[0] ?? path;
  return SETTINGS_TABS.find((tab) => settingsHref(tab) === bare) ?? "profile";
}

export function settingsHref(tab: SettingsTab): string {
  return `/settings/${tab}`;
}

/** The reference incomes, the newest first. */
export function readIncomes(value: unknown): readonly Income[] | null {
  const body = record(value);
  if (!Array.isArray(body?.items)) {
    return null;
  }
  const rows = listed(body.items, (row): Income | null => {
    const [monthlyMinor, months] = [num(row.monthly_minor), num(row.months_per_year)];
    return monthlyMinor === null || months === null || text(row.valid_from) === "" ? null : { label: text(row.label), monthlyMinor, months, from: text(row.valid_from) };
  });
  return newestFirst(rows);
}

export function incomeBody({ label, monthlyMinor, months, from }: Income): IncomeBody {
  return { label, monthly_minor: monthlyMinor, months_per_year: months, valid_from: from };
}

/** The order of the list on the page. */
export function newestFirst(incomes: readonly Income[]): readonly Income[] {
  return [...incomes].sort((a, b) => b.from.localeCompare(a.from));
}

/** The list with `next` in the place of the income that started on `before`. Empty for a new one. */
export function withIncome(incomes: readonly Income[], before: string, next: Income | null): readonly Income[] {
  return [...incomes.filter((row) => row.from !== before), ...(next === null ? [] : [next])];
}

/** The months of a year that are paid, or null for a text that is no number from 1 to 24. */
export function parseMonths(value: string): number | null {
  const months = /^\d{1,2}$/u.test(value.trim()) ? Number(value) : 0;
  return months >= 1 && months <= 24 ? months : null;
}

export function readClassifier(value: unknown): Classifier | null {
  const body = record(value);
  const samples = num(body?.n_samples);
  if (body === null || samples === null || text(body.trained_at) === "") {
    return null;
  }
  const metrics = record(body.metrics) ?? {};
  return {
    version: text(body.version),
    trainedAt: text(body.trained_at),
    samples,
    shares: { scope: shareOf(metrics[SHARE_FIELD.scope]), label: shareOf(metrics[SHARE_FIELD.label]), three: shareOf(metrics[SHARE_FIELD.three]) },
  };
}

/** The engine sends decimal texts, such as `0.914`. */
function shareOf(value: unknown): number | null {
  const share = text(value) === "" ? Number.NaN : Number(value);
  return share >= 0 && share <= 1 ? Math.round(share * 10_000) : null;
}

/** Why a new password cannot be sent, or null. The engine checks the rest. */
export function passwordFault(next: string, again: string): "short" | "different" | null {
  if (next.length < PASSWORD.least) {
    return "short";
  }
  return next === again ? null : "different";
}
