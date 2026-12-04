import { Stethoscope, UserCog, Users } from "lucide-react";
import type { AppRole } from "@/lib/constants";

export const ROLE_CARD: Record<AppRole, { title: string; description: string; icon: typeof Users; tone: string }> = {
  patient: { title: "Patient Login", description: "Manage your medicines, reminders and progress.", icon: Stethoscope, tone: "bg-primary-soft text-primary" },
  caregiver: { title: "Caregiver Login", description: "Monitor the patients assigned to your care.", icon: Users, tone: "bg-teal-soft text-teal" },
  admin: { title: "Administrator Login", description: "Manage users, assignments and platform settings.", icon: UserCog, tone: "bg-violet-soft text-violet" },
};
