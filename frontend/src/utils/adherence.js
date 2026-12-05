export function summarizeAdherence(logs, now = new Date()) {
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

export function dailyAdherence(logs, days, ymdOf, now = new Date()) {
  const byDay = new Map();
  for (const l of logs) {
    const k = ymdOf(l.scheduled_for);
    const arr = byDay.get(k);
    if (arr) arr.push(l);
    else byDay.set(k, [l]);
  }
  return days.map((ymd) => ({ ymd, ...summarizeAdherence(byDay.get(ymd) ?? [], now) }));
}

export function adherenceTone(rate) {
  if (rate === null) return "muted";
  if (rate >= 85) return "success";
  if (rate >= 65) return "warning";
  return "danger";
}
