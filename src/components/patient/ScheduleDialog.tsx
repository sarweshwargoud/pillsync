import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { WEEKDAYS } from "@/lib/constants";
import type { Medication, Schedule } from "@/lib/doses";
import { browserTz } from "@/lib/time";
import { cn } from "@/lib/utils";
import { invalidatePatient } from "./hooks";

const PRESETS = [
  { label: "Morning", time: "08:00" },
  { label: "Afternoon", time: "13:00" },
  { label: "Evening", time: "18:00" },
  { label: "Night", time: "21:30" },
];

export function ScheduleDialog({
  open,
  onOpenChange,
  patientId,
  medications,
  schedule,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  patientId: string;
  medications: Medication[];
  schedule?: Schedule | null;
}) {
  const qc = useQueryClient();
  const [medId, setMedId] = useState("");
  const [time, setTime] = useState("08:00");
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMedId(schedule?.medication_id ?? medications.find((m) => m.is_active)?.id ?? "");
    setTime(schedule?.time_of_day.slice(0, 5) ?? "08:00");
    setDays(schedule?.days_of_week ?? [0, 1, 2, 3, 4, 5, 6]);
    setError(null);
  }, [open, schedule, medications]);

  async function save() {
    if (!medId) {
      setError("Choose a medicine");
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(time)) {
      setError("Choose a time");
      return;
    }
    if (days.length === 0) {
      setError("Pick at least one day");
      return;
    }
    setSaving(true);
    const payload = { medication_id: medId, patient_id: patientId, time_of_day: `${time}:00`, days_of_week: days, timezone: browserTz(), is_active: true };
    const { error: err } = schedule
      ? await supabase.from("medication_schedules").update(payload).eq("id", schedule.id)
      : await supabase.from("medication_schedules").insert(payload);
    setSaving(false);
    if (err) {
      setError(err.message.includes("duplicate") ? "This medicine already has a dose at that time." : err.message);
      return;
    }
    toast.success(schedule ? "Schedule updated" : "Schedule added");
    await invalidatePatient(qc, patientId);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{schedule ? "Edit schedule" : "Add schedule"}</DialogTitle>
          <DialogDescription>Choose when a dose is due and which days it repeats.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Medicine</Label>
            <Select value={medId} onValueChange={setMedId} disabled={!!schedule}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a medicine" />
              </SelectTrigger>
              <SelectContent>
                {medications.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name} {m.dosage && `· ${m.dosage}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sched-time">Time</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="sched-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-32" />
              {PRESETS.map((p) => (
                <Button key={p.label} type="button" size="sm" variant={time === p.time ? "soft" : "outline"} onClick={() => setTime(p.time)}>
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Repeat on</Label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d, i) => {
                const on = days.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i].sort())}
                    className={cn("h-9 w-11 rounded-lg border text-xs font-semibold", on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
