import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { HeartHandshake } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { AccountSettings } from "@/components/shared/AccountSettings";
import { useMe } from "@/hooks/use-me";
import { myCaregiversQuery } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/patient/settings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(myCaregiversQuery(context.me.id)),
  component: PatientSettings,
});

function PatientSettings() {
  const me = useMe();
  const qc = useQueryClient();
  const { data: caregivers } = useSuspenseQuery(myCaregiversQuery(me.id));

  async function update(id: string, patch: { can_manage_stock?: boolean; status?: "removed" }) {
    const { error } = await supabase.from("caregiver_assignments").update(patch).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(patch.status ? "Caregiver access removed" : patch.can_manage_stock ? "Caregiver can now update your stock" : "Stock permission removed");
    await qc.invalidateQueries({ queryKey: ["my-caregivers", me.id] });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your profile, password and who can follow your progress." />
      <AccountSettings />
      <SectionCard title="My caregivers" description="Caregivers can view your medicines, schedule and dose history. They can never change prescriptions or doses.">
        {caregivers.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <HeartHandshake className="size-4" /> No caregivers are connected. Your administrator can connect one for you.
          </p>
        ) : (
          <ul className="divide-y">
            {caregivers.map((c) => (
              <li key={c.id} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="font-medium">{c.caregiver?.full_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.relationship ?? "Caregiver"} · {c.caregiver?.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={c.can_manage_stock} onCheckedChange={(v) => void update(c.id, { can_manage_stock: v })} aria-label="Allow stock updates" />
                    Allow stock updates
                  </label>
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="outline">
                        Remove access
                      </Button>
                    }
                    title={`Remove ${c.caregiver?.full_name ?? "this caregiver"}?`}
                    description="They will no longer see your medication information."
                    confirmLabel="Remove access"
                    destructive
                    onConfirm={() => void update(c.id, { status: "removed" })}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
