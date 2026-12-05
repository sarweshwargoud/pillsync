import { Activity, Droplet, HeartPulse, Pill, ShieldPlus, Sun, Syringe, Zap } from "lucide-react";
import { CATEGORY_TONE } from "@/utils/constants";
import { cn } from "@/utils/cn";

const ICONS = {
  "Blood Pressure": Activity,
  Diabetes: Droplet,
  Thyroid: Zap,
  Antibiotics: ShieldPlus,
  Vitamins: Sun,
  Heart: HeartPulse,
  Others: Pill,
};

export function MedIcon({ category, imageUrl, className, unit }) {
  if (imageUrl) {
    return <img src={imageUrl} alt="" loading="lazy" className={cn("size-11 shrink-0 rounded-xl object-cover ring-1 ring-border", className)} />;
  }
  const Icon = unit === "injection" ? Syringe : ICONS[category] ?? Pill;
  return (
    <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", CATEGORY_TONE[category] ?? CATEGORY_TONE.Others, className)}>
      <Icon className="size-5" />
    </span>
  );
}
