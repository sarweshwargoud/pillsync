import { addDaysYmd } from "./time";

// Transparent, rule-based refill prediction (plain arithmetic, not machine learning):
//   scheduled daily use = units per dose × scheduled doses per day
//   observed daily use  = units actually taken in the history window ÷ days in the window
//   daily use           = observed when there are at least 7 days of history and some intake, else scheduled
//   days remaining      = floor(stock ÷ daily use)
//   depletion date      = today + days remaining
//   refill date         = depletion date − refill lead days (never before today)

export interface RefillInput {
  quantityAvailable: number;
  doseQuantity: number;
  dosesPerDay: number;
  unitsTakenInWindow: number;
  historyDays: number;
  lowStockDays: number;
  refillLeadDays: number;
  today: string;
}

export type RefillStatus = "ok" | "low" | "critical" | "out" | "no_schedule";

export interface RefillPrediction {
  scheduledDailyUse: number;
  observedDailyUse: number | null;
  dailyUse: number;
  basis: "observed" | "scheduled" | "none";
  daysRemaining: number | null;
  depletionDate: string | null;
  refillDate: string | null;
  status: RefillStatus;
}

export const MIN_HISTORY_DAYS = 7;

export function predictRefill(i: RefillInput): RefillPrediction {
  const scheduledDailyUse = round2(i.doseQuantity * i.dosesPerDay);
  const observedDailyUse =
    i.historyDays >= MIN_HISTORY_DAYS ? round2(i.unitsTakenInWindow / i.historyDays) : null;

  let basis: RefillPrediction["basis"] = "none";
  let dailyUse = 0;
  if (observedDailyUse !== null && observedDailyUse > 0) {
    basis = "observed";
    dailyUse = observedDailyUse;
  } else if (scheduledDailyUse > 0) {
    basis = "scheduled";
    dailyUse = scheduledDailyUse;
  }

  if (i.quantityAvailable <= 0) {
    return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining: 0, depletionDate: i.today, refillDate: i.today, status: "out" };
  }
  if (dailyUse <= 0) {
    return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining: null, depletionDate: null, refillDate: null, status: "no_schedule" };
  }

  const daysRemaining = Math.floor(i.quantityAvailable / dailyUse);
  const depletionDate = addDaysYmd(i.today, daysRemaining);
  const refillOffset = Math.max(0, daysRemaining - i.refillLeadDays);
  const refillDate = addDaysYmd(i.today, refillOffset);
  const status: RefillStatus = daysRemaining <= 3 ? "critical" : daysRemaining <= i.lowStockDays ? "low" : "ok";

  return { scheduledDailyUse, observedDailyUse, dailyUse, basis, daysRemaining, depletionDate, refillDate, status };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
