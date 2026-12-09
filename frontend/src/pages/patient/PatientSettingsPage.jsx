import { useState } from "react";
import { Accessibility, HeartHandshake, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { AccountSettings } from "@/components/shared/AccountSettings";
import { FamilyCaregiverAccessSection } from "@/components/shared/FamilyCaregiverAccessSection";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { PatientOnboardingDialog } from "@/components/patient/PatientOnboardingDialog";
import { usePreferences } from "@/context/PreferencesContext";
import { extractErrorMessage } from "@/services/api";
import { MANAGEMENT_MODE_OPTIONS } from "@/utils/permissions";
import { cn } from "@/utils/cn";

export function PatientSettingsPage() {
  const { prefs, t, updatePreferences } = usePreferences();
  const [wizardOpen, setWizardOpen] = useState(false);

  async function savePref(patch, msg = "Preference saved") {
    try {
      await updatePreferences(patch);
      toast.success(msg);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to update preference."));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("nav.settings")}
        description="Your profile, language, Senior Mode accessibility, password and caregiver permissions."
        actions={
          <Button variant="outline" size="sm" onClick={() => setWizardOpen(true)}>
            <Sparkles className="size-4" /> Setup Assistant
          </Button>
        }
      />

      <SectionCard title={t("settings.languageTitle")} description={t("settings.languageDesc")}>
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("settings.preferredLanguage")}</Label>
              <LanguageSelector
                value={prefs.preferred_language || "en"}
                onChange={(code) => void savePref({ preferred_language: code }, "Language updated")}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t("settings.fontSize")}</Label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "normal", label: "Normal" },
                  { id: "large", label: "Large" },
                  { id: "extra_large", label: "Extra Large" },
                ].map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    variant={prefs.font_size === opt.id ? "default" : "outline"}
                    onClick={() => void savePref({ font_size: opt.id }, `Text size set to ${opt.label}`)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border p-3.5">
              <div className="pr-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <Accessibility className="size-4 text-primary" /> {t("settings.seniorMode")}
                </p>
                <p className="text-xs text-muted-foreground">{t("settings.seniorModeHint")}</p>
              </div>
              <Switch
                checked={Boolean(prefs.senior_mode_enabled)}
                onCheckedChange={(v) =>
                  void savePref(
                    { senior_mode_enabled: v, ...(v && prefs.font_size === "normal" ? { font_size: "large" } : {}) },
                    v ? "Senior Mode enabled" : "Standard mode restored",
                  )
                }
                aria-label="Senior Mode"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3.5">
              <div className="pr-3">
                <p className="text-sm font-semibold">{t("settings.contrast")}</p>
                <p className="text-xs text-muted-foreground">Stronger borders, bold text, and clearer focus outlines.</p>
              </div>
              <Switch
                checked={prefs.contrast_preference === "high"}
                onCheckedChange={(v) =>
                  void savePref({ contrast_preference: v ? "high" : "standard" }, v ? "High contrast enabled" : "Standard contrast restored")
                }
                aria-label="High Contrast"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3.5">
              <div className="pr-3">
                <p className="text-sm font-semibold">{t("settings.voiceEnabled")}</p>
                <p className="text-xs text-muted-foreground">Enable spoken instructions and voice assistant audio.</p>
              </div>
              <Switch
                checked={prefs.voice_enabled !== false}
                onCheckedChange={(v) => void savePref({ voice_enabled: v })}
                aria-label="Voice Guidance"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border p-3.5">
              <div className="pr-3">
                <p className="text-sm font-semibold">{t("settings.escalation")}</p>
                <p className="text-xs text-muted-foreground">Send caregiver follow-up if a scheduled dose stays unconfirmed.</p>
              </div>
              <Switch
                checked={prefs.escalation_enabled !== false}
                onCheckedChange={(v) => void savePref({ escalation_enabled: v })}
                aria-label="Caregiver Escalation"
              />
            </div>
          </div>

          <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qh-start">{t("settings.quietHours")} Start (no non-urgent alerts)</Label>
              <Input
                id="qh-start"
                type="time"
                value={prefs.quiet_hours_start || ""}
                onChange={(e) => void savePref({ quiet_hours_start: e.target.value || null })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qh-end">{t("settings.quietHours")} End</Label>
              <Input
                id="qh-end"
                type="time"
                value={prefs.quiet_hours_end || ""}
                onChange={(e) => void savePref({ quiet_hours_end: e.target.value || null })}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="How would you prefer to manage your medicines?"
        description="Your own access stays enabled in every mode. You can switch preference anytime."
      >
        <div className="grid gap-3 md:grid-cols-3">
          {MANAGEMENT_MODE_OPTIONS.map((opt) => {
            const active = (prefs.management_preference || "independent") === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => void savePref({ management_preference: opt.value }, "Management preference updated")}
                className={cn(
                  "rounded-xl border p-4 text-left transition-colors",
                  active
                    ? "border-primary bg-primary-soft/50 ring-1 ring-primary/30"
                    : "bg-card hover:border-primary/40",
                )}
              >
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <HeartHandshake className="size-4 text-primary" /> {opt.label}
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">{opt.hint}</p>
              </button>
            );
          })}
        </div>
        {(prefs.management_preference === "caregiver_assisted" || prefs.management_preference === "both") && (
          <p className="mt-3 text-xs text-muted-foreground">
            Invite a family member or caregiver below — they can start helping once they accept your invitation. Your independent access remains available at all times.
          </p>
        )}
      </SectionCard>

      <AccountSettings />
      <FamilyCaregiverAccessSection />
      <PatientOnboardingDialog openOverride={wizardOpen} onOpenChange={setWizardOpen} />
    </div>
  );
}
