import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Notification = Tables<"notifications">;
export type Prescription = Tables<"prescriptions">;
export type StockAdjustment = Tables<"stock_adjustments">;
export type Assignment = Tables<"caregiver_assignments">;

export const medicationsQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["meds", patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("medications")
        .select("*")
        .eq("patient_id", patientId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

export const schedulesQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["schedules", patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("medication_schedules")
        .select("*")
        .eq("patient_id", patientId)
        .order("time_of_day");
      if (error) throw error;
      return data;
    },
  });

/** Dose records from `days` days ago up to two days ahead. */
export const doseLogsQuery = (patientId: string, days = 35) =>
  queryOptions({
    queryKey: ["logs", patientId, days],
    queryFn: async () => {
      const from = new Date(Date.now() - days * 86_400_000).toISOString();
      const rows: Tables<"dose_logs">[] = [];
      for (let page = 0; page < 10; page++) {
        const { data, error } = await supabase
          .from("dose_logs")
          .select("*")
          .eq("patient_id", patientId)
          .gte("scheduled_for", from)
          .order("scheduled_for", { ascending: false })
          .range(page * 1000, page * 1000 + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
      }
      return rows;
    },
  });

export const stockAdjustmentsQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["stock", patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_adjustments")
        .select("*")
        .eq("patient_id", patientId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

export const prescriptionsQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["prescriptions", patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prescriptions")
        .select("*")
        .eq("patient_id", patientId)
        .order("uploaded_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

export const notificationsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["notifications", userId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

export const preferencesQuery = (userId: string) =>
  queryOptions({
    queryKey: ["prefs", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

/** Caregivers connected to a patient (as seen by the patient). */
export const myCaregiversQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["my-caregivers", patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("caregiver_assignments")
        .select("*, caregiver:profiles!caregiver_assignments_caregiver_id_fkey(id, full_name, email, phone)")
        .eq("patient_id", patientId)
        .eq("status", "active");
      if (error) throw error;
      return data;
    },
  });

/** Patients assigned to a caregiver. */
export const assignedPatientsQuery = (caregiverId: string) =>
  queryOptions({
    queryKey: ["assigned-patients", caregiverId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("caregiver_assignments")
        .select("*, patient:profiles!caregiver_assignments_patient_id_fkey(*)")
        .eq("caregiver_id", caregiverId)
        .eq("status", "active")
        .order("assigned_at");
      if (error) throw error;
      return data;
    },
  });

/** Everything a caregiver needs to monitor all assigned patients at once. */
export const caregiverOverviewQuery = (caregiverId: string, days = 14) =>
  queryOptions({
    queryKey: ["cg-overview", caregiverId, days],
    queryFn: async () => {
      const { data: assignments, error } = await supabase
        .from("caregiver_assignments")
        .select("*, patient:profiles!caregiver_assignments_patient_id_fkey(*)")
        .eq("caregiver_id", caregiverId)
        .eq("status", "active")
        .order("assigned_at");
      if (error) throw error;
      const ids = assignments.map((a) => a.patient_id);
      if (ids.length === 0) return { assignments, medications: [], schedules: [], logs: [] };
      const from = new Date(Date.now() - days * 86_400_000).toISOString();
      const [meds, scheds, logs] = await Promise.all([
        supabase.from("medications").select("*").in("patient_id", ids),
        supabase.from("medication_schedules").select("*").in("patient_id", ids),
        supabase.from("dose_logs").select("*").in("patient_id", ids).gte("scheduled_for", from).order("scheduled_for", { ascending: false }).limit(5000),
      ]);
      if (meds.error) throw meds.error;
      if (scheds.error) throw scheds.error;
      if (logs.error) throw logs.error;
      return { assignments, medications: meds.data, schedules: scheds.data, logs: logs.data };
    },
  });

export const patientProfileQuery = (patientId: string) =>
  queryOptions({
    queryKey: ["profile", patientId],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", patientId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

// ---------- admin ----------
export interface PlatformStats {
  total_users: number;
  active_users: number;
  total_patients: number;
  total_caregivers: number;
  total_admins: number;
  total_medications: number;
  active_medications: number;
  active_schedules: number;
  total_reminders: number;
  missed_events: number;
  taken_events: number;
  prescriptions_uploaded: number;
  refill_alerts: number;
  active_assignments: number;
  events_24h: number;
  logins_7d: number;
  refills_30d: number;
  adherence_trend: { day: string; taken: number; missed: number }[];
  registrations: { day: string; count: number }[];
  notifications_by_type: Record<string, number>;
  deliveries_by_status: { channel: string; status: string; count: number }[];
}

export const platformStatsQuery = () =>
  queryOptions({
    queryKey: ["admin", "stats"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_platform_stats");
      if (error) throw error;
      return data as unknown as PlatformStats;
    },
  });

async function fetchAdminUsers() {
  const { data, error } = await supabase.from("profiles").select("*, user_roles(role)").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type AdminUser = Awaited<ReturnType<typeof fetchAdminUsers>>[number];

export const adminUsersQuery = () => queryOptions({ queryKey: ["admin", "users"], queryFn: fetchAdminUsers });

export const adminAssignmentsQuery = () =>
  queryOptions({
    queryKey: ["admin", "assignments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("caregiver_assignments")
        .select(
          "*, caregiver:profiles!caregiver_assignments_caregiver_id_fkey(id, full_name, email), patient:profiles!caregiver_assignments_patient_id_fkey(id, full_name, email)",
        )
        .order("assigned_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

export const auditLogsQuery = (limit = 500) =>
  queryOptions({
    queryKey: ["admin", "audit", limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*, actor:profiles!audit_logs_actor_id_fkey(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data;
    },
  });

export const deliveryLogsQuery = () =>
  queryOptions({
    queryKey: ["admin", "deliveries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_deliveries")
        .select("*, user:profiles!notification_deliveries_user_id_fkey(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data;
    },
  });

export const systemSettingsQuery = () =>
  queryOptions({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("system_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
