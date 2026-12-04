import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { PatientCard } from "@/components/caregiver/PatientCard";
import { useCaregiverOverview } from "@/components/caregiver/useOverview";
import { useMe } from "@/hooks/use-me";
import { caregiverOverviewQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/caregiver/patients/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(caregiverOverviewQuery(context.me.id)),
  component: PatientsPage,
});

function PatientsPage() {
  const me = useMe();
  const patients = useCaregiverOverview(me.id);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const list = useMemo(
    () =>
      patients.filter(
        (p) =>
          p.patient.full_name.toLowerCase().includes(q.toLowerCase()) &&
          (filter === "all" || (filter === "attention" ? p.needsAttention : !p.needsAttention)),
      ),
    [patients, q, filter],
  );
  return (
    <div className="space-y-6">
      <PageHeader title="My Patients" description="Only patients explicitly assigned to you are shown." />
      <div className="grid gap-3 rounded-xl border bg-card p-3 shadow-card sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search patients…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search patients" />
        </div>
        <Tabs value={filter} onValueChange={setFilter}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="attention">Needs attention</TabsTrigger>
            <TabsTrigger value="ok">On track</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Users} title={patients.length ? "No matching patients" : "No patients assigned yet"} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <PatientCard key={p.patient.id} s={p} />
          ))}
        </div>
      )}
    </div>
  );
}
