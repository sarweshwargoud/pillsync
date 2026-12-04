import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Paperclip, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { CATEGORIES, CATEGORY_LABEL, FOOD_OPTIONS, FREQUENCY_OPTIONS, UNIT_OPTIONS, WEEKDAYS } from "@/lib/constants";
import type { Medication, Schedule } from "@/lib/doses";
import { prescriptionsQuery } from "@/lib/queries";
import { browserTz, ymdInTz } from "@/lib/time";
import { cn } from "@/lib/utils";
import { invalidatePatient } from "./hooks";

export interface MedicationPrefill {
  name?: string;
  dosage?: string;
  dose_quantity?: number;
  quantity?: number;
  frequency?: string;
  times?: string[];
  duration_days?: number | null;
  food_instructions?: string;
  notes?: string;
  category?: string;
}

interface FormState {
  name: string;
  category: string;
  dosage: string;
  dose_quantity: string;
  unit: string;
  quantity: string;
  frequency: string;
  start_date: string;
  end_date: string;
  food_instructions: string;
  notes: string;
  low_stock_days: string;
  refill_lead_days: string;
  times: string[];
  days: number[];
  prescription_id: string;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const schema = z.object({
  name: z.string().trim().min(1, "Enter the medicine name").max(120, "Name is too long"),
  dosage: z.string().trim().max(60, "Dosage is too long"),
  dose_quantity: z.number({ message: "Enter how many units per dose" }).positive("Must be more than 0").max(100),
  quantity: z.number({ message: "Enter the quantity you have" }).min(0, "Can't be negative").max(100000),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  low_stock_days: z.number().int().min(0).max(90),
  refill_lead_days: z.number().int().min(0).max(60),
  notes: z.string().max(1000, "Notes are too long"),
});

function toState(med: Medication | null | undefined, schedules: Schedule[], prefill: MedicationPrefill | undefined, today: string): FormState {
  if (med) {
    const times = schedules.map((s) => s.time_of_day.slice(0, 5)).sort();
    return {
      name: med.name,
      category: med.category,
      dosage: med.dosage,
      dose_quantity: String(med.dose_quantity),
      unit: med.unit,
      quantity: String(med.quantity_available),
      frequency: med.frequency,
      start_date: med.start_date,
      end_date: med.end_date ?? "",
      food_instructions: med.food_instructions,
      notes: med.notes ?? "",
      low_stock_days: String(med.low_stock_days),
      refill_lead_days: String(med.refill_lead_days),
      times,
      days: schedules[0]?.days_of_week ?? ALL_DAYS,
      prescription_id: med.prescription_id ?? "",
    };
  }
  const freq = FREQUENCY_OPTIONS.find((f) => f.value === prefill?.frequency) ?? FREQUENCY_OPTIONS[0];
  let end = "";
  if (prefill?.duration_days && prefill.duration_days > 0) {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + prefill.duration_days - 1);
    end = d.toISOString().slice(0, 10);
  }
  return {
    name: prefill?.name ?? "",
    category: prefill?.category && (CATEGORIES as readonly string[]).includes(prefill.category) ? prefill.category : "Others",
    dosage: prefill?.dosage ?? "",
    dose_quantity: String(prefill?.dose_quantity ?? 1),
    unit: "tablet",
    quantity: prefill?.quantity != null ? String(prefill.quantity) : "30",
    frequency: freq.value,
    start_date: today,
    end_date: end,
    food_instructions: prefill?.food_instructions && FOOD_OPTIONS.some((f) => f.value === prefill.food_instructions) ? prefill.food_instructions : "any",
    notes: prefill?.notes ?? "",
    low_stock_days: "7",
    refill_lead_days: "5",
    times: prefill?.times?.length ? prefill.times : [...freq.times],
    days: freq.value === "weekly" ? [1] : ALL_DAYS,
    prescription_id: "",
  };
}

export function MedicationFormDialog({
  open,
  onOpenChange,
  patientId,
  medication,
  schedules = [],
  prefill,
  prescriptionId,
  title,
  onSaved,
  highlight = [],
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  patientId: string;
  medication?: Medication | null;
  schedules?: Schedule[];
  prefill?: MedicationPrefill;
  prescriptionId?: string;
  title?: string;
  onSaved?: (id: string) => void;
  /** Fields to highlight as uncertain (from a prescription scan). */
  highlight?: string[];
}) {
  const qc = useQueryClient();
  const tz = browserTz();
  const today = ymdInTz(new Date(), tz);
  const [f, setF] = useState<FormState>(() => toState(medication, schedules, prefill, today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [rxFile, setRxFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const rx = useQuery({ ...prescriptionsQuery(patientId), enabled: open });

  useEffect(() => {
    if (open) {
      const s = toState(medication, schedules, prefill, today);
      if (prescriptionId) s.prescription_id = prescriptionId;
      setF(s);
      setErrors({});
      setImageFile(null);
      setRxFile(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, medication?.id]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const isEdit = !!medication;
  const hl = (k: string) => highlight.includes(k);

  function onFrequency(v: string) {
    const preset = FREQUENCY_OPTIONS.find((o) => o.value === v);
    setF((s) => ({
      ...s,
      frequency: v,
      times: preset && v !== "custom" ? [...preset.times] : s.times,
      days: v === "weekly" ? (s.days.length === 7 ? [1] : s.days) : v === "custom" ? s.days : ALL_DAYS,
    }));
  }

  async function uploadFile(file: File, folder: string) {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
    const path = `${patientId}/${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("patient-files").upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Upload failed: ${error.message}`);
    return path;
  }

  async function save() {
    const parsed = schema.safeParse({
      name: f.name,
      dosage: f.dosage,
      dose_quantity: Number(f.dose_quantity),
      quantity: Number(f.quantity),
      start_date: f.start_date,
      end_date: f.end_date,
      low_stock_days: Number(f.low_stock_days),
      refill_lead_days: Number(f.refill_lead_days),
      notes: f.notes,
    });
    const errs: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) errs[String(i.path[0])] = i.message;
    if (f.end_date && f.end_date < f.start_date) errs["end_date"] = "End date must be after the start date";
    const times = [...new Set(f.times.filter(Boolean))].sort();
    if (f.frequency !== "as_needed" && times.length === 0) errs["times"] = "Add at least one time";
    if (f.days.length === 0) errs["days"] = "Pick at least one day";
    if (imageFile && !imageFile.type.startsWith("image/")) errs["image"] = "Choose an image file";
    if (imageFile && imageFile.size > 10 * 1024 * 1024) errs["image"] = "Image must be under 10 MB";
    if (rxFile && rxFile.size > 10 * 1024 * 1024) errs["rx"] = "File must be under 10 MB";
    setErrors(errs);
    if (Object.keys(errs).length || !parsed.success) return;
    const v = parsed.data;

    setSaving(true);
    try {
      let image_path = medication?.image_path ?? null;
      if (imageFile) image_path = await uploadFile(imageFile, "medicines");
      let prescription_id: string | null = f.prescription_id || null;
      if (rxFile) {
        const path = await uploadFile(rxFile, "prescriptions");
        const { data: rxRow, error } = await supabase
          .from("prescriptions")
          .insert({ patient_id: patientId, file_path: path, file_name: rxFile.name, mime_type: rxFile.type, verification_status: "verified", verified_at: new Date().toISOString() })
          .select("id")
          .single();
        if (error) throw error;
        prescription_id = rxRow.id;
      }

      const row = {
        name: v.name,
        category: f.category,
        dosage: v.dosage,
        dose_quantity: v.dose_quantity,
        unit: f.unit,
        frequency: f.frequency,
        start_date: v.start_date,
        end_date: v.end_date || null,
        food_instructions: f.food_instructions,
        notes: v.notes || null,
        low_stock_days: v.low_stock_days,
        refill_lead_days: v.refill_lead_days,
        image_path,
        prescription_id,
      };

      let medId: string;
      if (isEdit && medication) {
        const { error } = await supabase.from("medications").update(row).eq("id", medication.id);
        if (error) throw error;
        medId = medication.id;
      } else {
        const { data, error } = await supabase
          .from("medications")
          .insert({ ...row, patient_id: patientId, quantity_available: 0, initial_quantity: 0 })
          .select("id")
          .single();
        if (error) throw error;
        medId = data.id;
        if (v.quantity > 0) {
          const { error: sErr } = await supabase
            .from("stock_adjustments")
            .insert({ medication_id: medId, patient_id: patientId, change_amount: v.quantity, reason: "initial", note: "Starting stock" });
          if (sErr) throw sErr;
        }
      }

      const desired = f.frequency === "as_needed" ? [] : times;
      const existing = isEdit ? schedules : [];
      const existingByTime = new Map(existing.map((s) => [s.time_of_day.slice(0, 5), s]));
      const toDelete = existing.filter((s) => !desired.includes(s.time_of_day.slice(0, 5))).map((s) => s.id);
      if (toDelete.length) {
        const { error } = await supabase.from("medication_schedules").delete().in("id", toDelete);
        if (error) throw error;
      }
      const keep = existing.filter((s) => desired.includes(s.time_of_day.slice(0, 5))).map((s) => s.id);
      if (keep.length) {
        const { error } = await supabase.from("medication_schedules").update({ days_of_week: f.days, is_active: true }).in("id", keep);
        if (error) throw error;
      }
      const toInsert = desired.filter((t) => !existingByTime.has(t));
      if (toInsert.length) {
        const { error } = await supabase.from("medication_schedules").insert(
          toInsert.map((t) => ({ medication_id: medId, patient_id: patientId, time_of_day: `${t}:00`, days_of_week: f.days, timezone: tz })),
        );
        if (error) throw error;
      }

      await Promise.all([invalidatePatient(qc, patientId), qc.invalidateQueries({ queryKey: ["prescriptions", patientId] })]);
      toast.success(isEdit ? `${v.name} updated` : `${v.name} added to your medicines`);
      onOpenChange(false);
      onSaved?.(medId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save this medicine");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title ?? (isEdit ? `Edit ${medication?.name}` : "Add medicine")}</DialogTitle>
          <DialogDescription>
            {highlight.length > 0
              ? "Fields marked in amber were unclear on the prescription — please check them against the original."
              : "Enter the details exactly as your doctor or pharmacist gave them."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5">
          <FieldGroup title="Medicine">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Medicine name" error={errors["name"]} highlight={hl("name")} className="sm:col-span-2">
                <Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Amlodipine" />
              </Field>
              <Field label="Category">
                <Select value={f.category} onValueChange={(v) => set("category", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {CATEGORY_LABEL[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Strength / dosage" error={errors["dosage"]} highlight={hl("dosage")}>
                <Input value={f.dosage} onChange={(e) => set("dosage", e.target.value)} placeholder="e.g. 5 mg" />
              </Field>
            </div>
          </FieldGroup>

          <FieldGroup title="Dose & stock">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Units per dose" error={errors["dose_quantity"]} highlight={hl("dose_quantity")}>
                <Input type="number" min={0.25} step={0.25} value={f.dose_quantity} onChange={(e) => set("dose_quantity", e.target.value)} />
              </Field>
              <Field label="Unit">
                <Select value={f.unit} onValueChange={(v) => set("unit", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNIT_OPTIONS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field
                label={isEdit ? "Quantity available" : "Quantity you have"}
                error={errors["quantity"]}
                highlight={hl("quantity")}
                hint={isEdit ? "Change stock from the Refills page" : undefined}
              >
                <Input type="number" min={0} value={f.quantity} disabled={isEdit} onChange={(e) => set("quantity", e.target.value)} />
              </Field>
            </div>
          </FieldGroup>

          <FieldGroup title="Schedule">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Frequency" highlight={hl("frequency")}>
                <Select value={f.frequency} onValueChange={onFrequency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCY_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Start date" error={errors["start_date"]}>
                <Input type="date" value={f.start_date} onChange={(e) => set("start_date", e.target.value)} />
              </Field>
              <Field label="End date (optional)" error={errors["end_date"]} highlight={hl("duration")}>
                <Input type="date" value={f.end_date} onChange={(e) => set("end_date", e.target.value)} />
              </Field>
            </div>
            {f.frequency !== "as_needed" && (
              <>
                <Field label="Times of day" error={errors["times"]} className="mt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {f.times.map((t, i) => (
                      <div key={i} className="flex items-center gap-1">
                        <Input
                          type="time"
                          value={t}
                          className="w-32"
                          aria-label={`Time ${i + 1}`}
                          onChange={(e) => set("times", f.times.map((x, j) => (j === i ? e.target.value : x)))}
                        />
                        <Button type="button" size="icon" variant="ghost" aria-label="Remove time" onClick={() => set("times", f.times.filter((_, j) => j !== i))}>
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button type="button" variant="outline" size="sm" onClick={() => set("times", [...f.times, "12:00"])}>
                      <Plus className="size-4" /> Add time
                    </Button>
                  </div>
                </Field>
                <Field label="Repeat on" error={errors["days"]} className="mt-4">
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((d, i) => {
                      const on = f.days.includes(i);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => set("days", on ? f.days.filter((x) => x !== i) : [...f.days, i].sort())}
                          className={cn(
                            "h-9 w-11 rounded-lg border text-xs font-semibold transition-colors",
                            on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:border-primary/40",
                          )}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              </>
            )}
          </FieldGroup>

          <FieldGroup title="Instructions">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Food instructions" highlight={hl("food_instructions")}>
                <Select value={f.food_instructions} onValueChange={(v) => set("food_instructions", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FOOD_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Low-stock alert (days left)">
                <Input type="number" min={0} max={90} value={f.low_stock_days} onChange={(e) => set("low_stock_days", e.target.value)} />
              </Field>
              <Field label="Refill lead time (days)">
                <Input type="number" min={0} max={60} value={f.refill_lead_days} onChange={(e) => set("refill_lead_days", e.target.value)} />
              </Field>
            </div>
            <Field label="Notes" error={errors["notes"]} className="mt-4">
              <Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Anything to remember about this medicine" />
            </Field>
          </FieldGroup>

          <FieldGroup title="Attachments">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Medicine photo" error={errors["image"]}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground hover:border-primary/50">
                  <ImagePlus className="size-4" />
                  <span className="truncate">{imageFile ? imageFile.name : medication?.image_path ? "Replace photo" : "Choose a photo"}</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />
                </label>
              </Field>
              <Field label="Prescription" error={errors["rx"]}>
                <div className="grid gap-2">
                  <Select value={f.prescription_id || "none"} onValueChange={(v) => set("prescription_id", v === "none" ? "" : v)} disabled={!!rxFile}>
                    <SelectTrigger>
                      <SelectValue placeholder="Link a prescription" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No prescription</SelectItem>
                      {(rx.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.file_name ?? "Prescription"} · {new Date(p.uploaded_at).toLocaleDateString()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground hover:border-primary/50">
                    <Paperclip className="size-3.5" />
                    <span className="truncate">{rxFile ? rxFile.name : "Or attach a new file (PDF or image)"}</span>
                    <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => setRxFile(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              </Field>
            </div>
          </FieldGroup>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {isEdit ? "Save changes" : prefill ? "Confirm & add medicine" : "Add medicine"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border p-4">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  error,
  hint,
  highlight,
  className,
  children,
}: {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  highlight?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", highlight && "rounded-lg bg-warning-soft p-2 ring-1 ring-warning/50", className)}>
      <Label className="flex items-center gap-1.5">
        {label}
        {highlight && <span className="rounded bg-warning px-1.5 py-px text-[10px] font-semibold text-warning-foreground">Check</span>}
      </Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
