import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Medication } from "@/lib/doses";
import { invalidatePatient } from "./hooks";

export function StockDialog({ medication, open, onOpenChange, onDone }: { medication: Medication | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"refill" | "set">("refill");
  const [amount, setAmount] = useState("30");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && medication) {
      setMode("refill");
      setAmount("30");
      setNote("");
      setError(null);
    }
  }, [open, medication]);

  if (!medication) return null;
  const current = Number(medication.quantity_available);

  async function save() {
    if (!medication) return;
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 0 || n > 100000) {
      setError("Enter a valid number");
      return;
    }
    const change = mode === "refill" ? n : n - current;
    if (change === 0) {
      setError(mode === "refill" ? "Enter how many you added" : "That's the current stock");
      return;
    }
    setSaving(true);
    const { error: err } = await supabase.from("stock_adjustments").insert({
      medication_id: medication.id,
      patient_id: medication.patient_id,
      change_amount: change,
      reason: mode === "refill" ? "refill" : "manual_adjustment",
      note: note.trim() || null,
    });
    setSaving(false);
    if (err) {
      setError(err.message.includes("row-level security") ? "You don't have permission to update this patient's stock." : err.message);
      return;
    }
    toast.success(mode === "refill" ? `Added ${n} ${medication.unit}s of ${medication.name}` : `${medication.name} stock set to ${n}`);
    await invalidatePatient(qc, medication.patient_id);
    await qc.invalidateQueries({ queryKey: ["cg-overview"] });
    onOpenChange(false);
    onDone?.();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Update stock · {medication.name}</DialogTitle>
          <DialogDescription>
            Currently {current} {medication.unit}s available.
          </DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(v) => setMode(v === "set" ? "set" : "refill")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="refill">Record a refill</TabsTrigger>
            <TabsTrigger value="set">Correct the count</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="stock-amount">{mode === "refill" ? `${medication.unit}s added` : `Actual ${medication.unit}s on hand`}</Label>
            <Input id="stock-amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
            {mode === "set" && Number.isFinite(Number(amount)) && (
              <p className="text-xs text-muted-foreground">
                Change: {Number(amount) - current > 0 ? "+" : ""}
                {Number(amount) - current}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stock-note">Note (optional)</Label>
            <Textarea id="stock-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Picked up from pharmacy" />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
