import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { expandDoses } from "./doses";
import { summarizeAdherence } from "./adherence";
import { computeRefills } from "@/lib/med-refills";
import { addDaysYmd, formatTimeOfDay, ymdInTz } from "./time";

export const ASSISTANT_INSTRUCTIONS = `You are the PillSync Health Assistant. You help one patient understand their OWN medication records in PillSync.
You may answer questions about: their medication schedules, today's and upcoming doses, dose history, refill status and adherence summaries.
Strict safety rules:
- Never prescribe, recommend, start, stop or switch any medicine.
- Never recommend changing a dose, timing or frequency, even if asked. Say the patient should ask their doctor or pharmacist.
- Never diagnose conditions or interpret symptoms. For symptoms, side effects or emergencies, tell them to contact a healthcare professional (or emergency services if urgent).
- Never invent medicine facts. Use only the records provided below. If something is not in the records, say clearly that it isn't available in PillSync.
- Do not discuss other people's data.
Style: warm, concise, plain language. Use short bullet lists for schedules. Use times exactly as given.
End answers that touch on clinical decisions with: "This isn't medical advice — please check with your doctor or pharmacist."`;

export async function buildPatientContext(sb: SupabaseClient<Database>, patientId: string): Promise<string> {
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: profile }, { data: meds }, { data: schedules }, { data: logs }] = await Promise.all([
    sb.from("profiles").select("full_name, timezone").eq("id", patientId).maybeSingle(),
    sb.from("medications").select("*").eq("patient_id", patientId),
    sb.from("medication_schedules").select("*").eq("patient_id", patientId),
    sb.from("dose_logs").select("*").eq("patient_id", patientId).gte("scheduled_for", from).order("scheduled_for", { ascending: false }).limit(2000),
  ]);
  const tz = profile?.timezone || "UTC";
  const now = new Date();
  const today = ymdInTz(now, tz);
  const medications = meds ?? [];
  const sch = schedules ?? [];
  const lg = logs ?? [];

  const doses = expandDoses({ medications, schedules: sch, logs: lg, fromYmd: today, toYmd: addDaysYmd(today, 1), tz, now });
  const refills = computeRefills(medications, sch, lg, today);
  const week = summarizeAdherence(lg.filter((l) => new Date(l.scheduled_for).getTime() > now.getTime() - 7 * 86_400_000), now);
  const month = summarizeAdherence(lg, now);
  const localNow = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short", timeZone: tz }).format(now);

  const lines: string[] = [];
  lines.push(`Patient: ${profile?.full_name ?? "Unknown"}. Current local time: ${localNow} (${tz}).`);
  lines.push(`Adherence (taken ÷ (taken+missed), past doses only): last 7 days ${week.rate ?? "n/a"}% (${week.taken} taken, ${week.missed} missed); last 30 days ${month.rate ?? "n/a"}% (${month.taken} taken, ${month.missed} missed).`);
  lines.push("\nMEDICINES:");
  if (!medications.length) lines.push("- none recorded");
  for (const m of medications) {
    const times = sch.filter((s) => s.medication_id === m.id).map((s) => formatTimeOfDay(s.time_of_day));
    const r = refills.find((x) => x.medication.id === m.id)?.prediction;
    const mAdh = summarizeAdherence(lg.filter((l) => l.medication_id === m.id), now);
    lines.push(
      `- ${m.name} ${m.dosage} (${m.category}); ${m.dose_quantity} ${m.unit} per dose; times: ${times.join(", ") || "as needed"}; food: ${m.food_instructions}; ` +
        `${m.is_active ? "active" : "paused"}; course ${m.start_date} to ${m.end_date ?? "ongoing"}; stock ${m.quantity_available} ${m.unit}s; ` +
        `${r?.daysRemaining != null ? `about ${r.daysRemaining} days left, runs out ${r.depletionDate}, refill by ${r.refillDate}` : "no refill estimate"}; ` +
        `30-day adherence ${mAdh.rate ?? "n/a"}%${m.notes ? `; notes: ${m.notes}` : ""}`,
    );
  }
  lines.push("\nTODAY AND TOMORROW'S DOSES:");
  for (const d of doses) {
    lines.push(`- ${d.ymd} ${formatTimeOfDay(d.timeOfDay)} ${d.medication.name} ${d.medication.dosage}: ${d.status}`);
  }
  lines.push("\nRECENT DOSE RECORDS (latest 25):");
  for (const l of lg.slice(0, 25)) {
    const m = medications.find((x) => x.id === l.medication_id);
    lines.push(`- ${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(l.scheduled_for))} ${m?.name ?? "?"}: ${l.status}`);
  }
  return lines.join("\n");
}
