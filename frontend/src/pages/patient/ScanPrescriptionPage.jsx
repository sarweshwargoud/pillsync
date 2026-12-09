import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileScan, FileText, Keyboard, Loader2, RotateCcw, ScanLine, Trash2, UploadCloud, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { MedicationFormDialog } from "@/components/patient/MedicationFormDialog";
import { useMe } from "@/hooks/useMe";
import { usePreferences } from "@/context/PreferencesContext";
import { prescriptionService } from "@/services/medicationService";
import { extractErrorMessage, fetchProtectedFileUrl } from "@/services/api";
import { FOOD_LABEL, FREQUENCY_LABEL, FREQUENCY_OPTIONS } from "@/utils/constants";
import { formatDateTime } from "@/utils/time";
import { cn } from "@/utils/cn";

const MAX = 10 * 1024 * 1024;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

function toPrefill(m) {
  const highlight = new Set(m.uncertain_fields || []);
  let frequency = m.frequency;
  if (frequency === "unknown") {
    highlight.add("frequency");
    frequency = m.times_per_day === 2 ? "twice_daily" : m.times_per_day === 3 ? "three_times_daily" : m.times_per_day === 4 ? "four_times_daily" : "once_daily";
  }
  if (m.food_instructions === "unknown") highlight.add("food_instructions");
  if (m.dose_quantity == null) highlight.add("dose_quantity");
  if (m.quantity == null) highlight.add("quantity");
  if (!m.dosage) highlight.add("dosage");
  const preset = FREQUENCY_OPTIONS.find((f) => f.value === frequency);
  return {
    prefill: {
      name: m.name,
      dosage: m.dosage,
      dose_quantity: m.dose_quantity ?? 1,
      ...(m.quantity != null ? { quantity: m.quantity } : {}),
      frequency,
      times: preset ? [...preset.times] : ["08:00"],
      duration_days: m.duration_days,
      food_instructions: m.food_instructions === "unknown" ? "any" : m.food_instructions,
      notes: m.instructions,
    },
    highlight: [...highlight],
  };
}

export function ScanPrescriptionPage({
  patientId,
  patientName,
  canUpload = true,
  canScan = true,
  canAddMed = true,
  embedded = false,
  onMedicationSaved,
} = {}) {
  const me = useMe();
  const targetPatientId = patientId || me?.id;
  const targetPatientName = patientName || (patientId ? "Patient" : me?.profile?.full_name || "Patient");
  const isCaregiverContext = Boolean(patientId && me?.id && patientId !== me.id);
  const { t } = usePreferences();
  const fileRef = useRef(null);
  const camRef = useRef(null);
  const [prescriptions, setPrescriptions] = useState([]);
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState("idle");
  const [error, setError] = useState(null);
  const [active, setActive] = useState(null);
  const [added, setAdded] = useState(new Set());
  const [form, setForm] = useState({ open: false, index: null });
  const [manual, setManual] = useState(false);

  const refresh = useCallback(async () => {
    if (!targetPatientId) return;
    try {
      const data = await prescriptionService.list(targetPatientId);
      setPrescriptions(data);
    } catch {
      // ignore initial list error
    }
  }, [targetPatientId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function runScan(rx) {
    setStage("reading");
    setError(null);
    try {
      const res = await prescriptionService.recognize(rx.id);
      await refresh();
      if (res.ok) {
        setActive({ rx: res.prescription || rx, extraction: res.extraction });
        setAdded(new Set());
        setStage("review");
      } else {
        setError(res.error || "Could not read prescription.");
        setStage("failed");
      }
    } catch (e) {
      setError(extractErrorMessage(e, "Scanning failed. Please try again."));
      setStage("failed");
      await refresh();
    }
  }

  async function handleFile(file) {
    if (!file) return;
    if (!ACCEPT.includes(file.type) && !file.type.startsWith("image/")) {
      setError("Please upload a photo (JPG, PNG, WEBP) or a PDF.");
      setStage("failed");
      return;
    }
    if (file.size > MAX) {
      setError("That file is larger than 10 MB. Try a smaller photo or PDF.");
      setStage("failed");
      return;
    }
    setError(null);
    setActive(null);
    setStage("uploading");
    try {
      const rx = await prescriptionService.upload(file, "pending", targetPatientId);
      await refresh();
      if (canScan) {
        await runScan(rx);
      } else {
        setStage("idle");
        toast.success(`Prescription uploaded for ${targetPatientName}`);
      }
    } catch (e) {
      setError(extractErrorMessage(e, "Upload failed."));
      setStage("failed");
    }
  }

  async function finish(status) {
    if (!active) return;
    try {
      await prescriptionService.updateStatus(active.rx.id, status);
      await refresh();
      toast.success(status === "verified" ? "Prescription saved and marked as verified" : "Scan discarded");
      setActive(null);
      setStage("idle");
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  }

  async function remove(rx) {
    try {
      await prescriptionService.remove(rx.id);
      if (active?.rx.id === rx.id) {
        setActive(null);
        setStage("idle");
      }
      toast.success("Prescription deleted");
      await refresh();
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  }

  const current = form.index !== null && active ? active.extraction.medicines[form.index] : undefined;
  const currentPrefill = current ? toPrefill(current) : undefined;
  const busy = stage === "uploading" || stage === "reading";

  return (
    <div className="space-y-6">
      {!embedded && (
        <PageHeader
          title={t("page.scanTitle")}
          description={t("page.scanDesc")}
          actions={
            canAddMed ? (
              <Button variant="outline" onClick={() => setManual(true)}>
                <Keyboard className="size-4" /> Enter manually
              </Button>
            ) : null
          }
        />
      )}

      {isCaregiverContext && (
        <Alert>
          <ScanLine className="size-4" />
          <AlertTitle>Uploading &amp; verifying for {targetPatientName}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Any prescription uploaded or medicine verified here belongs strictly to {targetPatientName}&apos;s account.</span>
            {canAddMed && (
              <Button size="sm" variant="outline" onClick={() => setManual(true)}>
                <Keyboard className="mr-1.5 size-4" /> Enter manually
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {canUpload && (
        <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!busy) void handleFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "relative overflow-hidden rounded-2xl border-2 border-dashed bg-card p-8 text-center shadow-card transition-colors md:p-12",
          drag ? "border-primary bg-primary-soft/40" : "border-border",
        )}
      >
        <div className="absolute inset-0 bg-hero-glow opacity-70" aria-hidden="true" />
        <div className="relative">
          <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-gradient-brand text-primary-foreground shadow-elevated">
            {busy ? <Loader2 className="size-8 animate-spin" /> : <ScanLine className="size-8" />}
          </span>
          <h2 className="mt-5 text-xl font-semibold">
            {busy ? (stage === "uploading" ? "Uploading your file…" : "Reading your prescription…") : "Drop a prescription here"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Photos (JPG, PNG, WEBP) or PDF, up to 10 MB.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>
              <UploadCloud className="size-4" /> Choose file
            </Button>
            <Button variant="outline" onClick={() => camRef.current?.click()} disabled={busy}>
              <Camera className="size-4" /> Take a photo
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
            aria-label="Upload prescription file"
          />
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
            aria-label="Take a photo of a prescription"
          />

          <ol className="mx-auto mt-8 grid max-w-lg grid-cols-3 gap-2 text-xs">
            {[
              { k: "uploading", l: "Upload" },
              { k: "reading", l: "Read" },
              { k: "review", l: "Review & confirm" },
            ].map((s, i) => {
              const order = ["uploading", "reading", "review"];
              const idx = order.indexOf(stage);
              const done = idx > i || (stage === "review" && i === 2);
              const now = idx === i && stage !== "review";
              return (
                <li
                  key={s.k}
                  className={cn(
                    "rounded-full border px-3 py-1.5 font-medium",
                    done ? "border-success/40 bg-success-soft text-success" : now ? "border-primary/40 bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  {i + 1}. {s.l}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      )}

      {stage === "failed" && error && (
        <Alert variant="destructive">
          <XCircle className="size-4" />
          <AlertTitle>We couldn't read that file</AlertTitle>
          <AlertDescription>
            {error}{" "}
            <Button variant="link" className="h-auto p-0" onClick={() => setManual(true)}>
              Add medicines manually
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {stage === "review" && active && (
        <SectionCard
          title="Review extracted medicines"
          description="Nothing has been added yet. Check each medicine against your prescription, then confirm."
          action={
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => void finish("rejected")}>
                Discard
              </Button>
              <Button size="sm" onClick={() => void finish("verified")} disabled={added.size === 0}>
                <CheckCircle2 className="size-4" /> Done
              </Button>
            </div>
          }
        >
          {active.extraction.legibility !== "clear" && (
            <Alert className="mb-4 border-warning/50 bg-warning-soft">
              <AlertTriangle className="size-4 text-warning-foreground" />
              <AlertTitle>Parts of this prescription were unclear</AlertTitle>
              <AlertDescription>Fields marked "Check" need your attention. Correct anything that doesn't match the original.</AlertDescription>
            </Alert>
          )}
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
            {active.extraction.prescriber && <span>Prescriber: {active.extraction.prescriber}</span>}
            {active.extraction.prescription_date && <span>Date: {active.extraction.prescription_date}</span>}
            {active.extraction.patient_name && <span>Patient: {active.extraction.patient_name}</span>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {active.extraction.medicines.map((m, i) => {
              const { highlight } = toPrefill(m);
              const isAdded = added.has(i);
              return (
                <div key={i} className={cn("rounded-xl border p-4", isAdded && "border-success/40 bg-success-soft/40")}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                    <div className="min-w-0">
                      <p className={cn("font-semibold", highlight.includes("name") && "rounded bg-warning-soft px-1")}>{m.name || "Unnamed medicine"}</p>
                      <p className={cn("text-sm text-muted-foreground", highlight.includes("dosage") && "rounded bg-warning-soft px-1")}>{m.dosage || "Strength not shown"}</p>
                      {typeof m.confidence === "number" && (
                        <p className="text-[11px] text-muted-foreground">OCR confidence: {Math.round(m.confidence * 100)}%</p>
                      )}
                    </div>
                    {isAdded ? <Badge variant="success">Added</Badge> : highlight.length > 0 ? <Badge variant="warning">{highlight.length} to check</Badge> : <Badge variant="info">Looks clear</Badge>}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <Fact label="Per dose" value={m.dose_quantity != null ? String(m.dose_quantity) : "—"} warn={highlight.includes("dose_quantity")} />
                    <Fact label="Quantity" value={m.quantity != null ? String(m.quantity) : "—"} warn={highlight.includes("quantity")} />
                    <Fact label="Frequency" value={FREQUENCY_LABEL[m.frequency] ?? "Unclear"} warn={highlight.includes("frequency")} />
                    <Fact label="Duration" value={m.duration_days ? `${m.duration_days} days` : "—"} warn={highlight.includes("duration")} />
                    <Fact label="Food" value={FOOD_LABEL[m.food_instructions] ?? "Unclear"} warn={highlight.includes("food_instructions")} />
                    <Fact label="Directions" value={m.instructions || "—"} />
                  </dl>
                  <Button className="mt-4 w-full" variant={isAdded ? "outline" : "default"} size="sm" disabled={isAdded} onClick={() => setForm({ open: true, index: i })}>
                    {isAdded ? "Added to my medicines" : "Review & add"}
                  </Button>
                </div>
              );
            })}
          </div>
          <details className="mt-5 rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Text read from the file</summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-sans text-xs text-muted-foreground">{active.extraction.raw_text || "No text"}</pre>
          </details>
        </SectionCard>
      )}

      <SectionCard title="Uploaded prescriptions" description={isCaregiverContext ? `Stored under ${targetPatientName}'s private prescription vault.` : "Your files are stored privately."}>
        {prescriptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No prescriptions uploaded yet.</p>
        ) : (
          <ul className="divide-y">
            {prescriptions.map((p) => (
              <PrescriptionRow
                key={p.id}
                rx={p}
                busy={busy}
                onReview={() => {
                  const ex = p.extracted_data;
                  if (ex && ex.medicines?.length) {
                    setActive({ rx: p, extraction: ex });
                    setAdded(new Set());
                    setStage("review");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
                onRetry={() => void runScan(p)}
                onDelete={() => void remove(p)}
              />
            ))}
          </ul>
        )}
      </SectionCard>

      <MedicationFormDialog
        open={form.open}
        onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))}
        patientId={targetPatientId}
        patientName={isCaregiverContext ? targetPatientName : undefined}
        prefill={currentPrefill?.prefill}
        highlight={currentPrefill?.highlight}
        prescriptionId={active?.rx.id}
        title="Confirm medicine details"
        onSaved={() => {
          if (form.index !== null) setAdded((s) => new Set(s).add(form.index));
          onMedicationSaved?.();
        }}
      />
      <MedicationFormDialog
        open={manual}
        onOpenChange={setManual}
        patientId={targetPatientId}
        patientName={isCaregiverContext ? targetPatientName : undefined}
        onSaved={() => onMedicationSaved?.()}
      />
    </div>
  );
}

function Fact({ label, value, warn }) {
  return (
    <div className={cn("rounded-md bg-muted/60 px-2 py-1.5", warn && "bg-warning-soft ring-1 ring-warning/50")}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium text-foreground">{value}</dd>
    </div>
  );
}

const RX_STATUS = {
  pending: { label: "Uploaded", variant: "muted" },
  processing: { label: "Reading…", variant: "info" },
  needs_review: { label: "Needs review", variant: "warning" },
  verified: { label: "Verified", variant: "success" },
  failed: { label: "Not readable", variant: "danger" },
  rejected: { label: "Discarded", variant: "muted" },
};

function PrescriptionRow({ rx, busy, onReview, onRetry, onDelete }) {
  const s = RX_STATUS[rx.verification_status] ?? { label: rx.verification_status, variant: "muted" };
  async function open() {
    if (!rx.file_path) return;
    try {
      const url = await fetchProtectedFileUrl(rx.file_path);
      if (url) window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Could not open file"));
    }
  }
  return (
    <li className="grid gap-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
      <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
        {rx.mime_type === "application/pdf" ? <FileText className="size-5" /> : <FileScan className="size-5" />}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{rx.file_name ?? "Prescription"}</p>
        <p className="text-xs text-muted-foreground">
          {formatDateTime(rx.uploaded_at)}
          {rx.error_message && ` · ${rx.error_message}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={s.variant}>{s.label}</Badge>
        {rx.file_path && (
          <Button size="sm" variant="ghost" onClick={() => void open()}>
            Open
          </Button>
        )}
        {rx.verification_status === "needs_review" && (
          <Button size="sm" variant="outline" onClick={onReview}>
            Review
          </Button>
        )}
        {(rx.verification_status === "failed" || rx.verification_status === "pending") && rx.file_path && (
          <Button size="sm" variant="outline" onClick={onRetry} disabled={busy}>
            <RotateCcw className="size-4" /> Retry
          </Button>
        )}
        <ConfirmDialog
          trigger={
            <Button size="icon" variant="ghost" aria-label="Delete prescription">
              <Trash2 className="size-4" />
            </Button>
          }
          title="Delete this prescription?"
          description="The file will be removed. Medicines you already added stay in your list."
          confirmLabel="Delete"
          destructive
          onConfirm={onDelete}
        />
      </div>
    </li>
  );
}
