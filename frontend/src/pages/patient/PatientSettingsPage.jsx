import { useCallback, useEffect, useState } from "react";
import { Accessibility, HeartHandshake, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { AccountSettings } from "@/components/shared/AccountSettings";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { PatientOnboardingDialog } from "@/components/patient/PatientOnboardingDialog";
import { usePreferences } from "@/context/PreferencesContext";
import { patientService } from "@/services/patientService";
import { extractErrorMessage } from "@/services/api";

export function PatientSettingsPage() {
  const { prefs, t, updatePreferences } = usePreferences();
  const [caregivers, setCaregivers] = useState([]);
  const [consents, setConsents] = useState([]);
  const [wizardOpen, setWizardOpen] = useState(false);

  const loadCaregivers = useCallback(async () => {
    try {
      const [data, consentRows] = await Promise.all([
        patientService.getCaregivers(),
        patientService.listConsents().catch(() => []),
      ]);
      setCaregivers(data);
      setConsents(consentRows || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadCaregivers();
  }, [loadCaregivers]);

  async function update(id, patch) {
    try {
      await patientService.updateCaregiver(id, patch);
      toast.success(
        patch.status
          ? "Caregiver access removed"
          : patch.can_manage_stock
            ? "Caregiver can now update your stock"
            : "Stock permission removed",
      );
      await loadCaregivers();
    } catch (e) {
      toast.error(extractErrorMessage(e));
    }
  }

  async function toggleEscalationConsent(caregiverId, granted) {
    try {
      await patientService.updateConsent({
        caregiver_id: caregiverId,
        consent_type: "missed_dose_escalation",
        status: granted ? "granted" : "revoked",
      });
      toast.success(granted ? "Escalation alerts consent granted" : "Escalation alerts consent revoked");
      await loadCaregivers();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Failed to update consent."));
    }
  }

  function hasEscalationConsent(caregiverId) {
    const latest = consents.find(
      (c) => c.caregiver_id === caregiverId && c.consent_type === "missed_dose_escalation",
    );
    return !latest || latest.status === "granted";
  }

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

      <AccountSettings />
      <SectionCard title="My caregivers" description="Caregivers can view your medicines, schedule and dose history. They can never change prescriptions or doses.">
        {caregivers.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <HeartHandshake className="size-4" /> No caregivers are connected. Your administrator can connect one for you.
          </p>
        ) : (
          <ul className="divide-y">
            {caregivers.map((c) => (
              <li key={c.id} className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="font-medium">{c.caregiver?.full_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.relationship ?? "Caregiver"} · {c.caregiver?.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={c.can_manage_stock} onCheckedChange={(v) => void update(c.id, { can_manage_stock: v })} aria-label="Allow stock updates" />
                    Allow stock updates
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch
                      checked={hasEscalationConsent(c.caregiver_id)}
                      onCheckedChange={(v) => void toggleEscalationConsent(c.caregiver_id, v)}
                      aria-label="Allow escalation alerts"
                    />
                    Missed-dose alerts
                  </label>
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="outline">
                        Remove access
                      </Button>
                    }
                    title={`Remove ${c.caregiver?.full_name ?? "this caregiver"}?`}
                    description="They will no longer see your medication information."
                    confirmLabel="Remove access"
                    destructive
                    onConfirm={() => void update(c.id, { status: "removed" })}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <PatientOnboardingDialog openOverride={wizardOpen} onOpenChange={setWizardOpen} />
    </div>
  );
}
