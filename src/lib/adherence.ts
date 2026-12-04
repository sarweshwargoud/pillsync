// Adherence = doses recorded as taken ÷ (taken + missed), over doses whose scheduled time has
// already passed. Future doses, doses not yet due and snoozed doses are left out until resolved.

export interface AdherenceLog {
  status: string;
  scheduled_for: string;
}

export interface AdherenceSummary {
  taken: number;
  missed: number;
  snoozed: number;
  /** Percentage 0–100, or null when no dose has been resolved yet. */
  rate: number | null;
}

export function summarizeAdherence(logs: AdherenceLog[], now: Date = new Date()): AdherenceSummary {
  let taken = 0;
  let missed = 0;
  let snoozed = 0;
  for (const l of logs) {
    if (new Date(l.scheduled_for).getTime() > now.getTime()) continue;
    if (l.status === "taken") taken++;
    else if (l.status === "missed") missed++;
    else if (l.status === "snoozed") snoozed++;
  }
  const resolved = taken + missed;
  return { taken, missed, snoozed, rate: resolved === 0 ? null : Math.round((taken / resolved) * 1000) / 10 };
}

export interface DailyAdherence extends AdherenceSummary {
  ymd: string;
}

export function dailyAdherence(
  logs: AdherenceLog[],
  days: string[],
  ymdOf: (iso: string) => string,
  now: Date = new Date(),
): DailyAdherence[] {
  const byDay = new Map<string, AdherenceLog[]>();
  for (const l of logs) {
    const k = ymdOf(l.scheduled_for);
    const arr = byDay.get(k);
    if (arr) arr.push(l);
    else byDay.set(k, [l]);
  }
  return days.map((ymd) => ({ ymd, ...summarizeAdherence(byDay.get(ymd) ?? [], now) }));
}

export function adherenceTone(rate: number | null): "success" | "warning" | "danger" | "muted" {
  if (rate === null) return "muted";
  if (rate >= 85) return "success";
  if (rate >= 65) return "warning";
  return "danger";
}
