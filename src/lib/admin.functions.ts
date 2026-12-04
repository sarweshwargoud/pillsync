import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Activates or deactivates an account: blocks sign-in at the auth level and flags the profile. */
export const setUserActiveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Only administrators can change account status.");
    if (data.userId === context.userId) throw new Error("You can't deactivate your own account.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: banErr } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
      ban_duration: data.active ? "none" : "876000h",
    });
    if (banErr) {
      console.error("[admin] ban update failed", banErr.message);
      throw new Error("Could not update the account's sign-in access.");
    }
    // Update through the admin's own session so the audit trigger records who did it.
    const { error } = await context.supabase.from("profiles").update({ is_active: data.active }).eq("id", data.userId);
    if (error) throw new Error("Could not update the profile.");
    return { ok: true };
  });
