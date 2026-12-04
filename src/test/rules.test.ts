import { describe, expect, it } from "vitest";
import { predictRefill } from "@/lib/refill";
import { summarizeAdherence } from "@/lib/adherence";
import { expandDoses, type Medication, type Schedule } from "@/lib/doses";
import { zonedToUtc } from "@/lib/time";

const base = { doseQuantity: 1, unitsTakenInWindow: 0, historyDays: 0, lowStockDays: 7, refillLeadDays: 5, today: "2026-12-02" };

describe("refill prediction", () => {
  it("60 tablets at 2 tablets per day lasts 30 days", () => {
    const p = predictRefill({ ...base, quantityAvailable: 60, doseQuantity: 1, dosesPerDay: 2 });
    expect(p.dailyUse).toBe(2);
    expect(p.daysRemaining).toBe(30);
    expect(p.depletionDate).toBe("2027-01-01");
    expect(p.refillDate).toBe("2026-12-27");
    expect(p.status).toBe("ok");
  });

  it("uses observed intake once there is a week of history, so missed doses stretch supply", () => {
    const p = predictRefill({ ...base, quantityAvailable: 20, dosesPerDay: 2, unitsTakenInWindow: 14, historyDays: 14 });
    expect(p.basis).toBe("observed");
    expect(p.dailyUse).toBe(1);
    expect(p.daysRemaining).toBe(20);
  });

  it("flags low and critical stock by days remaining", () => {
    expect(predictRefill({ ...base, quantityAvailable: 6, dosesPerDay: 1 }).status).toBe("low");
    expect(predictRefill({ ...base, quantityAvailable: 3, dosesPerDay: 1 }).status).toBe("critical");
    expect(predictRefill({ ...base, quantityAvailable: 0, dosesPerDay: 1 }).status).toBe("out");
  });
});

describe("adherence", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  it("is taken ÷ (taken + missed) and ignores future and snoozed doses", () => {
    const s = summarizeAdherence(
      [
        { status: "taken", scheduled_for: "2026-12-01T08:00:00Z" },
        { status: "taken", scheduled_for: "2026-12-01T20:00:00Z" },
        { status: "taken", scheduled_for: "2026-12-02T08:00:00Z" },
        { status: "missed", scheduled_for: "2026-12-02T09:00:00Z" },
        { status: "snoozed", scheduled_for: "2026-12-02T11:00:00Z" },
        { status: "taken", scheduled_for: "2026-12-02T20:00:00Z" },
      ],
      now,
    );
    expect(s.taken).toBe(3);
    expect(s.missed).toBe(1);
    expect(s.rate).toBe(75);
  });

  it("has no rate before any dose is due", () => {
    expect(summarizeAdherence([], now).rate).toBeNull();
  });
});

describe("dose schedule", () => {
  it("converts a schedule time in the patient's time zone to the right instant", () => {
    expect(zonedToUtc("2026-12-02", "08:00", "Asia/Kolkata").toISOString()).toBe("2026-12-02T02:30:00.000Z");
    expect(zonedToUtc("2026-07-01", "09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
  });

  it("only schedules doses on selected weekdays within the course dates", () => {
    const med = { id: "m1", is_active: true, start_date: "2026-11-30", end_date: "2026-12-04" } as Medication;
    const sched = { id: "s1", medication_id: "m1", time_of_day: "08:00:00", days_of_week: [1, 3, 5], timezone: "UTC", is_active: true } as Schedule;
    const doses = expandDoses({ medications: [med], schedules: [sched], logs: [], fromYmd: "2026-11-28", toYmd: "2026-12-06", tz: "UTC", now: new Date("2026-12-02T12:00:00Z") });
    // Mon 30 Nov, Wed 2 Dec, Fri 4 Dec
    expect(doses.map((d) => d.ymd)).toEqual(["2026-11-30", "2026-12-02", "2026-12-04"]);
    expect(doses.map((d) => d.status)).toEqual(["overdue", "overdue", "upcoming"]);
  });
});
