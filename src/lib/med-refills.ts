import { predictRefill, type RefillPrediction } from "./refill";
import { scheduledDosesPerDay, type DoseLog, type Medication, type Schedule } from "./doses";
import { diffDaysYmd } from "./time";

export const HISTORY_WINDOW_DAYS = 14;

export interface MedRefill {
  medication: Medication;
  prediction: RefillPrediction;
  dosesPerDay: number;
}

export function computeRefills(medications: Medication[], schedules: Schedule[], logs: DoseLog[], today: string): MedRefill[] {
  const windowStart = Date.now() - HISTORY_WINDOW_DAYS * 86_400_000;
  return medications
    .filter((m) => m.is_active)
    .map((m) => {
      const ms = schedules.filter((s) => s.medication_id === m.id);
      const dosesPerDay = scheduledDosesPerDay(ms);
      const daysSinceStart = Math.max(0, diffDaysYmd(today, m.start_date));
      const historyDays = Math.min(HISTORY_WINDOW_DAYS, daysSinceStart);
      const unitsTaken = logs
        .filter((l) => l.medication_id === m.id && l.status === "taken" && new Date(l.scheduled_for).getTime() >= windowStart)
        .reduce((s, l) => s + Number(l.quantity_consumed), 0);
      const prediction = predictRefill({
        quantityAvailable: Number(m.quantity_available),
        doseQuantity: Number(m.dose_quantity),
        dosesPerDay,
        unitsTakenInWindow: unitsTaken,
        historyDays,
        lowStockDays: m.low_stock_days,
        refillLeadDays: m.refill_lead_days,
        today,
      });
      return { medication: m, prediction, dosesPerDay };
    });
}

export const REFILL_STATUS: Record<RefillPrediction["status"], { label: string; variant: "success" | "warning" | "danger" | "muted" }> = {
  ok: { label: "In stock", variant: "success" },
  low: { label: "Running low", variant: "warning" },
  critical: { label: "Refill now", variant: "danger" },
  out: { label: "Out of stock", variant: "danger" },
  no_schedule: { label: "No schedule", variant: "muted" },
};
