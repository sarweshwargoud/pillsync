import { BarChart3, BellRing, FileScan, PackageSearch, ShieldCheck, Users, type LucideIcon } from "lucide-react";

export const FEATURES: { title: string; description: string; icon: LucideIcon; tone: string; points: string[] }[] = [
  {
    title: "Smart Medicine Reminders",
    description: "Morning, afternoon, evening and night reminders that keep running even when your browser is closed.",
    icon: BellRing,
    tone: "bg-primary-soft text-primary",
    points: ["Repeat by day of week", "Snooze in one tap", "Time-zone aware"],
  },
  {
    title: "AI Prescription Recognition",
    description: "Upload a prescription photo or PDF and review the medicines we read — nothing is added until you confirm.",
    icon: FileScan,
    tone: "bg-teal-soft text-teal",
    points: ["Photos, scans and PDFs", "Unclear fields highlighted", "Always editable"],
  },
  {
    title: "Medication Adherence Tracking",
    description: "Every dose you take or miss is recorded, so you can see exactly how consistently you follow your plan.",
    icon: ShieldCheck,
    tone: "bg-success-soft text-success",
    points: ["Taken, missed and snoozed", "No duplicate records", "Full history"],
  },
  {
    title: "Intelligent Refill Prediction",
    description: "We calculate when each medicine will run out from your stock and real intake, and tell you when to refill.",
    icon: PackageSearch,
    tone: "bg-warning-soft text-warning-foreground",
    points: ["Clear, transparent maths", "Low-stock alerts", "Refill history"],
  },
  {
    title: "Caregiver Monitoring",
    description: "Family members or nurses you're connected with can follow your progress and get alerted about missed doses.",
    icon: Users,
    tone: "bg-violet-soft text-violet",
    points: ["Only assigned caregivers", "You control stock access", "Missed-dose alerts"],
  },
  {
    title: "Health Analytics",
    description: "Daily, weekly and monthly charts that turn your dose history into understandable insights.",
    icon: BarChart3,
    tone: "bg-danger-soft text-destructive",
    points: ["Adherence trends", "Taken vs missed", "Downloadable reports"],
  },
];

export const STEPS = [
  { title: "Create your account", description: "Sign up as a patient or caregiver in under a minute." },
  { title: "Upload prescriptions or add medicines", description: "Scan a prescription or enter medicines manually." },
  { title: "Configure medication schedules", description: "Pick times of day and which days each medicine repeats." },
  { title: "Receive reminders", description: "Get notified when each dose is due — and when stock runs low." },
  { title: "Track doses and monitor progress", description: "Mark doses as taken and watch your adherence improve." },
];
