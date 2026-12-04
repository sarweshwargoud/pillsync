import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];

export const ROLE_META: Record<AppRole, { label: string; dashboard: "/patient/dashboard" | "/caregiver/dashboard" | "/admin/dashboard"}> = {
  patient: { label: "Patient", dashboard: "/patient/dashboard" },
  caregiver: { label: "Caregiver", dashboard: "/caregiver/dashboard" },
  admin: { label: "Administrator", dashboard: "/admin/dashboard" },
};

export function isAppRole(v: string): v is AppRole {
  return v === "patient" || v === "caregiver" || v === "admin";
}

export const DEMO_ACCOUNTS: Record<AppRole, { email: string; password: string; name: string }> = {
  patient: { email: "patient@pillsync.demo", password: "Patient@123", name: "Alex Morgan" },
  caregiver: { email: "caregiver@pillsync.demo", password: "Caregiver@123", name: "Jordan Smith" },
  admin: { email: "admin@pillsync.demo", password: "Admin@123", name: "System Administrator" },
};

export const CATEGORIES = ["Blood Pressure", "Diabetes", "Thyroid", "Antibiotics", "Vitamins", "Heart", "Others"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<string, string> = {
  "Blood Pressure": "Blood Pressure",
  Diabetes: "Diabetes",
  Thyroid: "Thyroid",
  Antibiotics: "Antibiotics",
  Vitamins: "Vitamins",
  Heart: "Heart Medications",
  Others: "Others",
};

/** Tailwind classes for each category's icon tile. */
export const CATEGORY_TONE: Record<string, string> = {
  "Blood Pressure": "bg-primary-soft text-primary",
  Diabetes: "bg-violet-soft text-violet",
  Thyroid: "bg-teal-soft text-teal",
  Antibiotics: "bg-warning-soft text-warning-foreground",
  Vitamins: "bg-success-soft text-success",
  Heart: "bg-danger-soft text-destructive",
  Others: "bg-muted text-muted-foreground",
};

export const FOOD_OPTIONS = [
  { value: "before_food", label: "Before food" },
  { value: "after_food", label: "After food" },
  { value: "with_food", label: "With food" },
  { value: "empty_stomach", label: "Empty stomach" },
  { value: "any", label: "Any time" },
] as const;

export const FOOD_LABEL: Record<string, string> = Object.fromEntries(FOOD_OPTIONS.map((o) => [o.value, o.label]));

export const FREQUENCY_OPTIONS = [
  { value: "once_daily", label: "Once daily", times: ["08:00"] },
  { value: "twice_daily", label: "Twice daily", times: ["08:00", "20:00"] },
  { value: "three_times_daily", label: "Three times daily", times: ["08:00", "14:00", "20:00"] },
  { value: "four_times_daily", label: "Four times daily", times: ["08:00", "12:00", "16:00", "21:00"] },
  { value: "weekly", label: "Weekly", times: ["09:00"] },
  { value: "as_needed", label: "As needed", times: [] },
  { value: "custom", label: "Custom", times: ["09:00"] },
] as const;

export const FREQUENCY_LABEL: Record<string, string> = Object.fromEntries(FREQUENCY_OPTIONS.map((o) => [o.value, o.label]));

export const UNIT_OPTIONS = ["tablet", "capsule", "ml", "drop", "puff", "injection", "sachet"] as const;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const NOTIFICATION_TYPE_LABEL: Record<string, string> = {
  reminder: "Reminder",
  missed_dose: "Missed dose",
  refill: "Refill",
  prescription_expiry: "Prescription",
  caregiver: "Caregiver",
  system: "System",
  emergency: "Emergency",
};
