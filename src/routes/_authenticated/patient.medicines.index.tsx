import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpDown, Eye, MoreVertical, Pause, Pencil, Pill, Play, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { MedIcon } from "@/components/app/MedIcon";
import { Pager, paginate } from "@/components/app/Pager";
import { MedicationFormDialog } from "@/components/patient/MedicationFormDialog";
import { ensurePatientData, invalidatePatient, usePatientData, useSignedUrl } from "@/components/patient/hooks";
import { computeRefills, REFILL_STATUS } from "@/lib/med-refills";
import { useMe, useMyTz } from "@/hooks/use-me";
import { CATEGORIES, CATEGORY_LABEL, FOOD_LABEL, FREQUENCY_LABEL } from "@/lib/constants";
import type { Medication } from "@/lib/doses";
import { supabase } from "@/integrations/supabase/client";
import { formatTimeOfDay, formatYmd, ymdInTz } from "@/lib/time";

type Sort = "name" | "refill";
interface Search {
  q?: string | undefined;
  category?: string | undefined;
  sort?: Sort | undefined;
  page?: number | undefined;
}

export const Route = createFileRoute("/_authenticated/patient/medicines/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["q"] === "string" && s["q"]) out.q = s["q"];
    if (typeof s["category"] === "string" && s["category"]) out.category = s["category"];
    if (s["sort"] === "refill" || s["sort"] === "name") out.sort = s["sort"];
    const p = Number(s["page"]);
    if (Number.isFinite(p) && p > 1) out.page = Math.floor(p);
    return out;
  },
  loader: ({ context }) => ensurePatientData(context.queryClient, context.me.id),
  component: MedicinesPage,
});

function MedicinesPage() {
  const me = useMe();
  const tz = useMyTz();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const { medications, schedules, logs } = usePatientData(me.id);
  const today = ymdInTz(new Date(), tz);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Medication | null>(null);
  const [deleting, setDeleting] = useState<Medication | null>(null);
  const [q, setQ] = useState(search.q ?? "");

  const refillById = useMemo(
    () => new Map(computeRefills(medications, schedules, logs, today).map((r) => [r.medication.id, r])),
    [medications, schedules, logs, today],
  );

  const filtered = useMemo(() => {
    const term = (search.q ?? "").toLowerCase();
    let list = medications.filter(
      (m) => (!term || m.name.toLowerCase().includes(term) || m.dosage.toLowerCase().includes(term)) && (!search.category || m.category === search.category),
    );
    if (search.sort === "refill") {
      list = [...list].sort((a, b) => (refillById.get(a.id)?.prediction.refillDate ?? "9999").localeCompare(refillById.get(b.id)?.prediction.refillDate ?? "9999"));
    } else {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [medications, search.q, search.category, search.sort, refillById]);

  const { items, page, pageCount } = paginate(filtered, search.page ?? 1, 9);

  async function toggleActive(m: Medication) {
    const { error } = await supabase.from("medications").update({ is_active: !m.is_active }).eq("id", m.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(m.is_active ? `${m.name} paused — no reminders until you resume it` : `${m.name} resumed`);
    await invalidatePatient(qc, me.id);
  }

  async function remove(m: Medication) {
    const { error } = await supabase.from("medications").delete().eq("id", m.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${m.name} deleted`);
    setDeleting(null);
    await invalidatePatient(qc, me.id);
  }

  return (
    <div>
      <PageHeader
        title="My Medicines"
        description="Everything you take, with dosage, schedule and stock in one place."
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/patient/scan-prescription">Scan prescription</Link>
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" /> Add medicine
            </Button>
          </>
        }
      />

      <div className="mb-5 grid gap-3 rounded-xl border bg-card p-3 shadow-card md:grid-cols-[minmax(0,1fr)_220px_200px]">
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate({ search: (prev) => ({ ...prev, q: q || undefined, page: undefined }) });
          }}
        >
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              void navigate({ search: (prev) => ({ ...prev, q: e.target.value || undefined, page: undefined }), replace: true });
            }}
            placeholder="Search medicines…"
            className="pl-9"
            aria-label="Search medicines"
          />
        </form>
        <Select value={search.category ?? "all"} onValueChange={(v) => void navigate({ search: (prev) => ({ ...prev, category: v === "all" ? undefined : v, page: undefined }) })}>
          <SelectTrigger aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={search.sort ?? "name"} onValueChange={(v) => void navigate({ search: (prev) => ({ ...prev, sort: v === "refill" ? "refill" : undefined }) })}>
          <SelectTrigger aria-label="Sort">
            <ArrowUpDown className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">Sort by name</SelectItem>
            <SelectItem value="refill">Sort by refill date</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {medications.length === 0 ? (
        <EmptyState
          icon={Pill}
          title="No medicines yet"
          description="Add your first medicine manually or scan a prescription to get started."
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="size-4" /> Add medicine
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title="No matching medicines" description="Try a different search or category." />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((m) => {
              const r = refillById.get(m.id);
              const times = schedules.filter((s) => s.medication_id === m.id).map((s) => formatTimeOfDay(s.time_of_day));
              return (
                <MedicineCard
                  key={m.id}
                  medication={m}
                  times={times}
                  refill={r?.prediction.refillDate ? formatYmd(r.prediction.refillDate) : null}
                  status={r ? REFILL_STATUS[r.prediction.status] : null}
                  onEdit={() => {
                    setEditing(m);
                    setFormOpen(true);
                  }}
                  onToggle={() => void toggleActive(m)}
                  onDelete={() => setDeleting(m)}
                />
              );
            })}
          </div>
          <Pager page={page} pageCount={pageCount} total={filtered.length} label="medicines" onPage={(p) => void navigate({ search: (prev) => ({ ...prev, page: p > 1 ? p : undefined }) })} />
        </>
      )}

      <MedicationFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        patientId={me.id}
        medication={editing}
        schedules={editing ? schedules.filter((s) => s.medication_id === editing.id) : []}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the medicine, its schedule, dose history and stock records. To keep the history, pause it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => deleting && void remove(deleting)}>
              Delete medicine
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MedicineCard({
  medication: m,
  times,
  refill,
  status,
  onEdit,
  onToggle,
  onDelete,
}: {
  medication: Medication;
  times: string[];
  refill: string | null;
  status: { label: string; variant: "success" | "warning" | "danger" | "muted" } | null;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const img = useSignedUrl(m.image_path);
  return (
    <article className="flex flex-col rounded-xl border bg-card p-5 shadow-card transition-shadow hover:shadow-elevated">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
        <MedIcon category={m.category} imageUrl={img.data ?? null} unit={m.unit} />
        <div className="min-w-0">
          <Link to="/patient/medicines/$medicationId" params={{ medicationId: m.id }} className="block truncate font-semibold hover:text-primary">
            {m.name}
          </Link>
          <p className="truncate text-sm text-muted-foreground">
            {m.dosage || "—"} · {m.dose_quantity} {m.unit}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Actions for ${m.name}`}>
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link to="/patient/medicines/$medicationId" params={{ medicationId: m.id }}>
                <Eye className="size-4" /> View details
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil className="size-4" /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggle}>
              {m.is_active ? <Pause className="size-4" /> : <Play className="size-4" />} {m.is_active ? "Pause" : "Resume"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="size-4" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="info">{CATEGORY_LABEL[m.category] ?? m.category}</Badge>
        {!m.is_active && <Badge variant="muted">Paused</Badge>}
        {m.is_active && status && <Badge variant={status.variant}>{status.label}</Badge>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Frequency</dt>
          <dd className="font-medium">{FREQUENCY_LABEL[m.frequency] ?? m.frequency}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">In stock</dt>
          <dd className="font-medium">
            {Number(m.quantity_available)} {m.unit}s
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Times</dt>
          <dd className="truncate font-medium">{times.length ? times.join(", ") : "As needed"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Refill by</dt>
          <dd className="font-medium">{refill ?? "—"}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{FOOD_LABEL[m.food_instructions]}</p>
    </article>
  );
}
