import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { ROLE_META, type AppRole } from "./constants";

export type Profile = Tables<"profiles">;

export interface CurrentUser {
  id: string;
  email: string;
  profile: Profile | null;
  roles: AppRole[];
}

export const currentUserQuery = (userId: string) =>
  queryOptions({
    queryKey: ["me", userId],
    staleTime: 60_000,
    queryFn: async (): Promise<CurrentUser> => {
      const [{ data: profile, error: pErr }, { data: roles, error: rErr }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      if (pErr) throw pErr;
      if (rErr) throw rErr;
      return {
        id: userId,
        email: profile?.email ?? "",
        profile: profile ?? null,
        roles: (roles ?? []).map((r) => r.role),
      };
    },
  });

// "Remember me" off: keep the session only for this browser session.
const SESSION_ONLY_KEY = "pillsync.session-only";
const SESSION_ALIVE_KEY = "pillsync.session-alive";

export function setRememberMe(remember: boolean) {
  if (remember) {
    localStorage.removeItem(SESSION_ONLY_KEY);
  } else {
    localStorage.setItem(SESSION_ONLY_KEY, "1");
  }
  sessionStorage.setItem(SESSION_ALIVE_KEY, "1");
}

export async function enforceSessionOnly() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(SESSION_ONLY_KEY) && !sessionStorage.getItem(SESSION_ALIVE_KEY)) {
    localStorage.removeItem(SESSION_ONLY_KEY);
    await supabase.auth.signOut();
  }
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "Incorrect email or password.";
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox for the confirmation link.";
  if (m.includes("banned")) return "This account has been deactivated. Contact your administrator.";
  if (m.includes("rate limit")) return "Too many attempts. Please wait a moment and try again.";
  return message;
}

export class RoleMismatchError extends Error {
  constructor(public actualRole: AppRole | null) {
    super(
      actualRole
        ? `This is a ${ROLE_META[actualRole].label.toLowerCase()} account. Please use the ${ROLE_META[actualRole].label} login instead.`
        : "This account has no role assigned yet. Contact your administrator.",
    );
  }
}

export async function signInForRole(email: string, password: string, role: AppRole, remember: boolean) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(friendlyAuthError(error.message));
  const uid = data.user.id;
  const [{ data: roles }, { data: profile }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", uid),
    supabase.from("profiles").select("is_active").eq("id", uid).maybeSingle(),
  ]);
  if (profile && !profile.is_active) {
    await supabase.auth.signOut();
    throw new Error("This account has been deactivated. Contact your administrator.");
  }
  const roleList = (roles ?? []).map((r) => r.role);
  if (!roleList.includes(role)) {
    await supabase.auth.signOut();
    throw new RoleMismatchError(roleList[0] ?? null);
  }
  setRememberMe(remember);
  await supabase
    .from("audit_logs")
    .insert({ actor_id: uid, action: "login", target_type: "user", target_id: uid, details: { role } });
  return uid;
}

export async function signOutEverywhere(queryClient: QueryClient) {
  await queryClient.cancelQueries();
  queryClient.clear();
  await supabase.auth.signOut();
}
