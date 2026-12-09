import { useMemo, useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { PageSkeleton } from "@/components/app/PageSkeleton";
import { AddPatientDialog } from "@/components/caregiver/AddPatientDialog";
import { CaregiverInvitationsSection } from "@/components/caregiver/CaregiverInvitationsSection";
import { PatientCard } from "@/components/caregiver/PatientCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCaregiverOverview } from "@/hooks/useCaregiverOverview";

export function CaregiverPatientsPage() {
  const { patients, loading, error, reload } = useCaregiverOverview(14);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [addOpen, setAddOpen] = useState(false);
  const [inviteTick, setInviteTick] = useState(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (filter === "attention" && !p.needsAttention) return false;
      if (filter === "ok" && p.needsAttention) return false;
      if (!q) return true;
      return `${p.patient.full_name} ${p.patient.email} ${p.assignment.relationship ?? ""}`.toLowerCase().includes(q);
    });
  }, [patients, search, filter]);

  if (loading) return <PageSkeleton />;

  if (error) {
    return (
      <div>
        <PageHeader title="Assigned patients" />
        <EmptyState icon={Users} title="Could not load patients" description={error} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assigned patients"
        description={`${patients.length} patient${patients.length === 1 ? "" : "s"} under your care.`}
        actions={
          <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
            <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Invite Patient
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or relationship…" className="max-w-xs" />
        <Tabs value={filter} onValueChange={setFilter}>
          <TabsList>
            <TabsTrigger value="all">All ({patients.length})</TabsTrigger>
            <TabsTrigger value="attention">Needs attention ({patients.filter((p) => p.needsAttention).length})</TabsTrigger>
            <TabsTrigger value="ok">On track ({patients.filter((p) => !p.needsAttention).length})</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching patients"
          description="Adjust your search or filter, or invite a patient by email or phone."
          action={
            <Button type="button" variant="outline" onClick={() => setAddOpen(true)}>
              <UserPlus className="mr-1.5 size-4" /> Invite Patient
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => (
            <PatientCard key={s.patient.id} s={s} />
          ))}
        </div>
      )}

      <CaregiverInvitationsSection
        refreshTrigger={inviteTick}
        onChanged={async () => {
          await reload();
        }}
      />

      <AddPatientDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onAssigned={async () => {
          setInviteTick((n) => n + 1);
          await reload();
        }}
      />
    </div>
  );
}
