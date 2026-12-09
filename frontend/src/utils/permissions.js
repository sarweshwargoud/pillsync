export const PERMISSION_OPTIONS = [
  { key: "view_profile", label: "View patient profile", category: "read", locked: true },
  { key: "view_medications", label: "View medication list", category: "read" },
  { key: "add_medications", label: "Add medicines", category: "clinical" },
  { key: "upload_prescriptions", label: "Upload prescriptions", category: "clinical" },
  { key: "scan_medicines", label: "Scan prescriptions & medicines", category: "clinical" },
  { key: "create_schedules", label: "Create & update medication schedules", category: "clinical" },
  { key: "edit_medications", label: "Edit medicine status & notes", category: "clinical" },
  { key: "log_doses", label: "Mark doses as Taken, Missed or Snoozed", category: "tracking" },
  { key: "view_history", label: "View medication history", category: "read" },
  { key: "view_analytics", label: "View adherence reports", category: "read" },
  { key: "manage_refills", label: "Manage stock & refill information", category: "inventory" },
  { key: "receive_notifications", label: "Receive patient notifications", category: "notifications" },
  { key: "manage_caregivers", label: "Manage other caregiver assignments", category: "admin" },
];

export const PERMISSION_LABEL = Object.fromEntries(PERMISSION_OPTIONS.map((p) => [p.key, p.label]));

export const DEFAULT_VIEW_ONLY_PERMISSIONS = [
  "view_profile",
  "view_medications",
  "view_history",
  "view_analytics",
  "receive_notifications",
];

export const DEFAULT_ASSISTED_PERMISSIONS = [
  "view_profile",
  "view_medications",
  "add_medications",
  "upload_prescriptions",
  "scan_medicines",
  "create_schedules",
  "edit_medications",
  "log_doses",
  "view_history",
  "view_analytics",
  "manage_refills",
  "receive_notifications",
];

export const RELATIONSHIP_OPTIONS = [
  "Son",
  "Daughter",
  "Spouse",
  "Parent",
  "Relative",
  "Professional Caregiver",
  "Other",
];

export const MANAGEMENT_MODE_OPTIONS = [
  {
    value: "independent",
    label: "I can manage my medicines myself.",
    hint: "Full independent access to add medicines, scan prescriptions, and track reminders. You can still invite caregivers optionally.",
  },
  {
    value: "caregiver_assisted",
    label: "I need help from a caregiver.",
    hint: "Designed for family or caregiver assistance after they accept your invitation. Your own patient access stays available too.",
  },
  {
    value: "both",
    label: "I want both myself and my caregiver to manage my medicines.",
    hint: "Shared medication workspace where both you and permitted caregivers can upload prescriptions and coordinate care.",
  },
];

export function hasCaregiverPermission(assignment, permission) {
  if (!assignment || assignment.status !== "active") return false;
  const list = Array.isArray(assignment.permissions) ? assignment.permissions : [];
  if (list.includes(permission)) return true;
  if (permission === "manage_refills" && assignment.can_manage_stock) return true;
  if (list.length === 0 && DEFAULT_VIEW_ONLY_PERMISSIONS.includes(permission)) return true;
  return false;
}

export function maskEmail(email) {
  if (!email || !email.includes("@")) return email || "";
  const [local, domain] = email.split("@");
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}
