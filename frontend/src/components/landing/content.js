import { BarChart3, BellRing, FileScan, PackageSearch, ShieldCheck, Users } from "lucide-react";

export const FEATURES = [
  {
    titleKey: "feat.1.title",
    descKey: "feat.1.desc",
    title: "Smart Medicine Reminders",
    description: "Morning, afternoon, evening and night reminders that keep running even when your browser is closed.",
    icon: BellRing,
    tone: "bg-primary-soft text-primary",
    points: ["Repeat by day of week", "Snooze in one tap", "Time-zone aware"],
  },
  {
    titleKey: "feat.2.title",
    descKey: "feat.2.desc",
    title: "AI Prescription Recognition",
    description: "Upload a prescription photo or PDF and review the medicines we read — nothing is added until you confirm.",
    icon: FileScan,
    tone: "bg-teal-soft text-teal",
    points: ["Photos, scans and PDFs", "Unclear fields highlighted", "Always editable"],
  },
  {
    titleKey: "feat.3.title",
    descKey: "feat.3.desc",
    title: "Medication Adherence Tracking",
    description: "Every dose you take or miss is recorded, so you can see exactly how consistently you follow your plan.",
    icon: ShieldCheck,
    tone: "bg-success-soft text-success",
    points: ["Taken, missed and snoozed", "No duplicate records", "Full history"],
  },
  {
    titleKey: "feat.4.title",
    descKey: "feat.4.desc",
    title: "Intelligent Refill Prediction",
    description: "We calculate when each medicine will run out from your stock and real intake, and tell you when to refill.",
    icon: PackageSearch,
    tone: "bg-warning-soft text-warning-foreground",
    points: ["Clear, transparent maths", "Low-stock alerts", "Refill history"],
  },
  {
    titleKey: "feat.5.title",
    descKey: "feat.5.desc",
    title: "Caregiver Monitoring",
    description: "Family members or nurses you're connected with can follow your progress and get alerted about missed doses.",
    icon: Users,
    tone: "bg-violet-soft text-violet",
    points: ["Only assigned caregivers", "You control stock access", "Missed-dose alerts"],
  },
  {
    titleKey: "feat.6.title",
    descKey: "feat.6.desc",
    title: "Health Analytics",
    description: "Daily, weekly and monthly charts that turn your dose history into understandable insights.",
    icon: BarChart3,
    tone: "bg-danger-soft text-destructive",
    points: ["Adherence trends", "Taken vs missed", "Downloadable reports"],
  },
];

export const STEPS = [
  { titleKey: "step.1.title", descKey: "step.1.desc", title: "Create your account", description: "Sign up as a patient or caregiver in under a minute." },
  { titleKey: "step.2.title", descKey: "step.2.desc", title: "Upload prescriptions or add medicines", description: "Scan a prescription or enter medicines manually." },
  { titleKey: "step.3.title", descKey: "step.3.desc", title: "Configure medication schedules", description: "Pick times of day and which days each medicine repeats." },
  { titleKey: "step.4.title", descKey: "step.4.desc", title: "Receive reminders", description: "Get notified when each dose is due — and when stock runs low." },
  { titleKey: "step.5.title", descKey: "step.5.desc", title: "Track doses and monitor progress", description: "Mark doses as taken and watch your adherence improve." },
];
