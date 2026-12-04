import { dailyAdherence, summarizeAdherence } from "./adherence";
import { addDaysYmd, formatYmd, ymdInTz, ymdRange } from "./time";

/** Daily (14 days), weekly (8 weeks) and monthly (6 months) adherence series from dose records. */
export function buildAnalytics(logs: { status: string; scheduled_for: string; medication_id: string }[], tz: string) {
  const today = ymdInTz(new Date(), tz);
  const ymdOf = (iso: string) => ymdInTz(new Date(iso), tz);
  const daily = dailyAdherence(logs, ymdRange(addDaysYmd(today, -13), today), ymdOf).map((d) => ({ label: formatYmd(d.ymd), ...d }));

  const weekly = Array.from({ length: 8 }, (_, i) => {
    const end = addDaysYmd(today, -7 * (7 - i));
    const start = addDaysYmd(end, -6);
    const s = summarizeAdherence(logs.filter((l) => {
      const y = ymdOf(l.scheduled_for);
      return y >= start && y <= end;
    }));
    return { label: i === 7 ? "This week" : formatYmd(start), ...s };
  });

  const monthly = Array.from({ length: 6 }, (_, i) => {
    const [y, m] = today.split("-").map(Number);
    const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 - (5 - i), 1));
    const key = d.toISOString().slice(0, 7);
    const s = summarizeAdherence(logs.filter((l) => ymdOf(l.scheduled_for).startsWith(key)));
    return { label: formatYmd(`${key}-01`, { month: "short" }), ...s };
  });
  return { daily, weekly, monthly };
}

