import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionCard } from "@/components/app/SectionCard";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/hooks/use-me";

const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(100),
  phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, "Use digits, spaces, +, ( ) and - only"),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
});

export function AccountSettings() {
  const me = useMe();
  const qc = useQueryClient();
  const p = me.profile;
  const [form, setForm] = useState({ full_name: p?.full_name ?? "", phone: p?.phone ?? "", date_of_birth: p?.date_of_birth ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const r = profileSchema.safeParse(form);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: r.data.full_name, phone: r.data.phone || null, date_of_birth: r.data.date_of_birth || null })
      .eq("id", me.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Profile updated");
    await qc.invalidateQueries({ queryKey: ["me", me.id] });
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    if (!pw.current) {
      setPwError("Enter your current password");
      return;
    }
    if (pw.next.length < 8 || !/[A-Z]/.test(pw.next) || !/[0-9]/.test(pw.next)) {
      setPwError("Use at least 8 characters with an uppercase letter and a number");
      return;
    }
    if (pw.next !== pw.confirm) {
      setPwError("New passwords don't match");
      return;
    }
    if (me.profile?.is_demo) {
      setPwError("Passwords can't be changed on demo accounts.");
      return;
    }
    setPwSaving(true);
    const { error: signErr } = await supabase.auth.signInWithPassword({ email: me.email, password: pw.current });
    if (signErr) {
      setPwSaving(false);
      {
      setPwError("Your current password is incorrect");
      return;
    }
    }
    const { error } = await supabase.auth.updateUser({ password: pw.next });
    setPwSaving(false);
    if (error) {
      setPwError(error.message);
      return;
    }
    setPw({ current: "", next: "", confirm: "" });
    toast.success("Password changed");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SectionCard title="Profile" description={me.email}>
        <form onSubmit={saveProfile} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="full_name">Full name</Label>
            <Input id="full_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            {errors["full_name"] && <p className="text-xs text-destructive">{errors["full_name"]}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              {errors["phone"] && <p className="text-xs text-destructive">{errors["phone"]}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dob">Date of birth</Label>
              <Input id="dob" type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Time zone: {p?.timezone} (follows your device automatically)</p>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save profile
          </Button>
        </form>
      </SectionCard>
      <SectionCard title="Change password">
        <form onSubmit={changePassword} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="cur">Current password</Label>
            <PasswordInput id="cur" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="new">New password</Label>
              <PasswordInput id="new" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Confirm</Label>
              <PasswordInput id="confirm" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            </div>
          </div>
          {pwError && <p className="text-sm text-destructive">{pwError}</p>}
          <Button type="submit" variant="outline" disabled={pwSaving}>
            {pwSaving && <Loader2 className="size-4 animate-spin" />} Update password
          </Button>
        </form>
      </SectionCard>
    </div>
  );
}
