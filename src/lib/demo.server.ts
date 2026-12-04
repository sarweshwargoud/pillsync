// Server-only: provisions the fixed demo accounts and fills them with sample data.
const PRIMARY = [
  { email: "patient@pillsync.demo", password: "Patient@123", full_name: "Alex Morgan", requested_role: "patient" },
  { email: "caregiver@pillsync.demo", password: "Caregiver@123", full_name: "Jordan Smith", requested_role: "caregiver" },
  // Created as a patient by the sign-up trigger, then switched to admin by seed_demo_data().
  { email: "admin@pillsync.demo", password: "Admin@123", full_name: "System Administrator", requested_role: "patient" },
] as const;

const SUPPORTING = [
  { email: "maria.chen@pillsync.demo", full_name: "Maria Chen", requested_role: "patient" },
  { email: "robert.james@pillsync.demo", full_name: "Robert James", requested_role: "patient" },
  { email: "priya.patel@pillsync.demo", full_name: "Priya Patel", requested_role: "patient" },
  { email: "sam.lee@pillsync.demo", full_name: "Sam Lee", requested_role: "caregiver" },
] as const;

export async function ensureDemoAccounts(timezone: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const all = [...PRIMARY, ...SUPPORTING];
  const { data: existing, error } = await supabaseAdmin
    .from("profiles")
    .select("id, email")
    .in("email", all.map((u) => u.email));
  if (error) throw new Error("Could not check demo accounts");
  const byEmail = new Map((existing ?? []).map((p) => [p.email, p.id]));

  let created = 0;
  for (const u of all) {
    if (byEmail.has(u.email)) continue;
    const password = "password" in u ? u.password : `${crypto.randomUUID()}Aa1!`;
    const { error: cErr } = await supabaseAdmin.auth.admin.createUser({
      email: u.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: u.full_name, requested_role: u.requested_role, timezone },
    });
    if (cErr && !/already|registered|exists/i.test(cErr.message)) {
      console.error("[demo] createUser failed", u.email, cErr.message);
      throw new Error("Could not create demo accounts");
    }
    created++;
  }

  // Keep the three public demo logins usable: restore their known passwords and re-activate them.
  for (const u of PRIMARY) {
    const id = byEmail.get(u.email);
    if (!id) continue;
    await supabaseAdmin.auth.admin.updateUserById(id, { password: u.password, ban_duration: "none" });
    await supabaseAdmin.from("profiles").update({ is_active: true }).eq("id", id);
  }

  if (created > 0) {
    if (timezone) {
      await supabaseAdmin.from("profiles").update({ timezone }).eq("email", "patient@pillsync.demo");
    }
    const { error: sErr } = await supabaseAdmin.rpc("seed_demo_all");
    if (sErr) {
      console.error("[demo] seed failed", sErr.message);
      throw new Error("Could not load demo data");
    }
  }
  return { created };
}
