import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpDown, Eye, MoreVertical, Pause, Pencil, Pill, Play, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { MedIcon } from "@/components/app/MedIcon";
import { Pager, paginate } from "@/components/app/Pager";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { MedicationFormDialog } from "@/components/patient/MedicationFormDialog";
import { usePatientData } from "@/hooks/usePatientData";
import { usePreferences } from "@/context/PreferencesContext";
import { useProtectedUrl } from "@/hooks/useProtectedUrl";
import { useMe, useMyTz } from "@/hooks/useMe";
import { computeRefills, REFILL_STATUS } from "@/utils/medRefills";
import { CATEGORIES, CATEGORY_LABEL, FOOD_LABEL, FREQUENCY_LABEL } from "@/utils/constants";
import { medicationService } from "@/services/medicationService";
import { extractErrorMessage } from "@/services/api";
import { formatTimeOfDay, formatYmd, ymdInTz } from "@/utils/time";

export function MedicinesPage() {
  const me = useMe();
  const tz = useMyTz();
  const { t } = usePreferences();
  const [searchParams, setSearchParams] = useSearchParams();
  const { medications, schedules, logs, loading, reload } = usePatientData(me?.id, 35);
  const today = ymdInTz(new Date(), tz);

  const qParam = searchParams.get("q") || "";
  const categoryParam = searchParams.get("category") || "";
  const sortParam = searchParams.get("sort") === "refill" ? "refill" : "name";
  const pageParam = Math.max(1, Number(searchParams.get("page") || 1));

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [q, setQ] = useState(qParam);

  function updateSearch(patch) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    setSearchParams(next, { replace: true });
  }

  const refillById = useMemo(
    () => new Map(computeRefills(medications, schedules, logs, today).map((r) => [r.medication.id, r])),
    [medications, schedules, logs, today],
  );

  const filtered = useMemo(() => {
    const term = qParam.toLowerCase();
    let list = medications.filter(
      (m) => (!term || m.name.toLowerCase().includes(term) || m.dosage.toLowerCase().includes(term)) && (!categoryParam || m.category === categoryParam),
    );
    if (sortParam === "refill") {
      list = [...list].sort((a, b) => (refillById.get(a.id)?.prediction.refillDate ?? "9999").localeCompare(refillById.get(b.id)?.prediction.refillDate ?? "9999"));
    } else {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [medications, qParam, categoryParam, sortParam, refillById]);

  const { items, page, pageCount } = paginate(filtered, pageParam, 9);

  async function toggleActive(m) {
    try {
      await medicationService.update(m.id, { is_active: !m.is_active });
      toast.success(m.is_active ? `${m.name} paused — no reminders until you resume it` : `${m.name} resumed`);
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  }

  async function remove(m) {
    try {
      await medicationService.remove(m.id);
      toast.success(`${m.name} deleted`);
      setDeleting(null);
      await reload();
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  }

  if (loading && medications.length === 0) return <PageSkeleton />;

  return (
    <div>
      <PageHeader
        title={t("nav.medicines")}
        description={t("page.medicinesDesc")}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/patient/scan-prescription">{t("dash.scanRx")}</Link>
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-4" /> {t("dash.addMedicine")}
            </Button>
          </>
        }
      />

      <div className="mb-5 grid gap-3 rounded-xl border bg-card p-3 shadow-card md:grid-cols-[minmax(0,1fr)_220px_200px]">
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            updateSearch({ q: q || null, page: null });
          }}
        >
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              updateSearch({ q: e.target.value || null, page: null });
            }}
            placeholder={t("meds.searchPlaceholder")}
            className="pl-9"
            aria-label={t("meds.searchPlaceholder")}
          />
        </form>
        <Select value={categoryParam || "all"} onValueChange={(v) => updateSearch({ category: v === "all" ? null : v, page: null })}>
          <SelectTrigger aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("meds.allCategories")}</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sortParam} onValueChange={(v) => updateSearch({ sort: v === "refill" ? "refill" : null })}>
          <SelectTrigger aria-label="Sort">
            <ArrowUpDown className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">{t("meds.sortName")}</SelectItem>
            <SelectItem value="refill">{t("meds.sortRefill")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {medications.length === 0 ? (
        <EmptyState
          icon={Pill}
          title={t("meds.noneTitle")}
          description={t("meds.noneDesc")}
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="size-4" /> {t("dash.addMedicine")}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title={t("meds.noMatch")} description={t("meds.noMatchDesc")} />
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
                  statusKey={r ? r.prediction.status : null}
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
          <Pager page={page} pageCount={pageCount} total={filtered.length} label="medicines" onPage={(p) => updateSearch({ page: p > 1 ? p : null })} />
        </>
      )}

      <MedicationFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        patientId={me?.id}
        medication={editing}
        schedules={editing ? schedules.filter((s) => s.medication_id === editing.id) : []}
        onSaved={reload}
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

function MedicineCard({ medication: m, times, refill, statusKey, status, onEdit, onToggle, onDelete }) {
  const { t } = usePreferences();
  const imgUrl = useProtectedUrl(m.image_path);
  return (
    <article className="flex flex-col rounded-xl border bg-card p-5 shadow-card transition-shadow hover:shadow-elevated">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
        <MedIcon category={m.category} imageUrl={imgUrl} unit={m.unit} />
        <div className="min-w-0">
          <Link to={`/patient/medicines/${m.id}`} className="block truncate font-semibold hover:text-primary">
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
              <Link to={`/patient/medicines/${m.id}`}>
                <Eye className="size-4" /> {t("meds.viewDetails")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil className="size-4" /> {t("meds.edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggle}>
              {m.is_active ? <Pause className="size-4" /> : <Play className="size-4" />} {m.is_active ? t("meds.pause") : t("meds.resume")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="size-4" /> {t("meds.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="info">{CATEGORY_LABEL[m.category] ?? m.category}</Badge>
        {!m.is_active && <Badge variant="muted">{t("meds.paused")}</Badge>}
        {m.is_active && status && <Badge variant={status.variant}>{statusKey ? t(`refill.${statusKey}`, status.label) : status.label}</Badge>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">{t("meds.frequency")}</dt>
          <dd className="font-medium">{FREQUENCY_LABEL[m.frequency] ?? m.frequency}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("meds.inStock")}</dt>
          <dd className="font-medium">
            {Number(m.quantity_available)} {m.unit}s
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("meds.times")}</dt>
          <dd className="truncate font-medium">{times.length ? times.join(", ") : t("meds.asNeeded")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("meds.refillBy")}</dt>
          <dd className="font-medium">{refill ?? "—"}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{t(`food.${m.food_instructions}`, FOOD_LABEL[m.food_instructions])}</p>
    </article>
  );
}
