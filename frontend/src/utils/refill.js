import { addDaysYmd } from "./time";

export const MIN_HISTORY_DAYS = 7;

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function predictRefill(i) {
  const scheduledDailyUse = round2(i.doseQuantity * i.dosesPerDay);
  const observedDailyUse = i.historyDays >= MIN_HISTORY_DAYS ? round2(i.unitsTakenInWindow / i.historyDays) : null;

  let basis = "none";
  let dailyUse = 0;
  if (observedDailyUse !== null && observedDailyUse > 0) {
    basis = "observed";
    dailyUse = observedDailyUse;
  } else if (scheduledDailyUse > 0) {
    basis = "scheduled";
    dailyUse = scheduledDailyUse;
  }

  if (i.quantityAvailable <= 0) {
    return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining: 0, depletionDate: i.today, refillDate: i.today, status: "out", confidence: basis !== "none" ? "high" : "low" };
  }
  if (dailyUse <= 0) {
    return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining: null, depletionDate: null, refillDate: null, status: "no_schedule", confidence: "low" };
  }

  const daysRemaining = Math.floor(i.quantityAvailable / dailyUse);
  const depletionDate = addDaysYmd(i.today, daysRemaining);
  const refillOffset = Math.max(0, daysRemaining - i.refillLeadDays);
  const refillDate = addDaysYmd(i.today, refillOffset);
  const status = daysRemaining <= 3 ? "critical" : daysRemaining <= i.lowStockDays ? "low" : "ok";
  const confidence = basis === "observed" && i.historyDays >= MIN_HISTORY_DAYS ? "high" : basis === "scheduled" ? "medium" : "low";

  return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining, depletionDate, refillDate, status, confidence };
}
