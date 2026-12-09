import { useEffect, useState } from "react";
import { Accessibility, Check, HeartHandshake, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { useAuth } from "@/context/AuthContext";
import { usePreferences } from "@/context/PreferencesContext";
import { MANAGEMENT_MODE_OPTIONS } from "@/utils/permissions";
import { cn } from "@/utils/cn";

export function PatientOnboardingDialog({ openOverride, onOpenChange }) {
  const { user } = useAuth();
  const { prefs, updatePreferences } = usePreferences();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState(prefs.preferred_language || "en");
  const [seniorMode, setSeniorMode] = useState(Boolean(prefs.senior_mode_enabled));
  const [fontSize, setFontSize] = useState(prefs.font_size || "normal");
  const [contrast, setContrast] = useState(prefs.contrast_preference || "standard");
  const [voiceEnabled, setVoiceEnabled] = useState(prefs.voice_enabled !== false);
  const [managementPref, setManagementPref] = useState(prefs.management_preference || "independent");
  const [saving, setSaving] = useState(false);

  const isControlled = openOverride !== undefined;
  const isOpen = isControlled ? openOverride : open;

  useEffect(() => {
    setLang(prefs.preferred_language || "en");
    setSeniorMode(Boolean(prefs.senior_mode_enabled));
    setFontSize(prefs.font_size || "normal");
    setContrast(prefs.contrast_preference || "standard");
    setVoiceEnabled(prefs.voice_enabled !== false);
    setManagementPref(prefs.management_preference || "independent");
  }, [prefs]);

  useEffect(() => {
    if (isControlled) return;
    if (user?.roles?.includes("patient") && !user?.profile?.is_demo && !prefs.onboarding_completed) {
      setOpen(true);
    }
  }, [isControlled, user?.id, user?.roles, user?.profile?.is_demo, prefs.onboarding_completed]);

  function setDialogOpen(v) {
    if (isControlled) onOpenChange?.(v);
    else setOpen(v);
  }

  async function save() {
    setSaving(true);
    try {
      await updatePreferences({
        preferred_language: lang,
        senior_mode_enabled: seniorMode,
        font_size: fontSize,
        contrast_preference: contrast,
        voice_enabled: voiceEnabled,
        management_preference: managementPref,
        onboarding_completed: true,
      });
      toast.success("Language & comfort preferences saved");
      setDialogOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setDialogOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-primary" /> Personalize PillSync
          </DialogTitle>
          <DialogDescription>
            Choose your preferred language and viewing comfort. You can update these anytime in Settings.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Preferred Language (22 Indian Languages + English)</Label>
            <LanguageSelector value={lang} onChange={setLang} />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/30 p-3.5">
            <div className="space-y-0.5">
              <Label className="flex items-center gap-2 text-base font-semibold">
                <Accessibility className="size-4 text-primary" /> Enable Senior Mode
              </Label>
              <p className="text-xs text-muted-foreground">
                Larger text, big touch buttons, simple daily cards, and spoken medication instructions.
              </p>
            </div>
            <Switch
              checked={seniorMode}
              onCheckedChange={(v) => {
                setSeniorMode(v);
                if (v && fontSize === "normal") setFontSize("large");
              }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Text Size</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "normal", label: "Normal" },
                  { id: "large", label: "Large" },
                  { id: "extra_large", label: "XL" },
                ].map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={fontSize === opt.id ? "default" : "outline"}
                    onClick={() => setFontSize(opt.id)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Contrast</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: "standard", label: "Standard" },
                  { id: "high", label: "High" },
                ].map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={contrast === opt.id ? "default" : "outline"}
                    onClick={() => setContrast(opt.id)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1.5 font-semibold">
              <HeartHandshake className="size-4 text-primary" /> How would you prefer to manage your medicines?
            </Label>
            <div className="space-y-1.5">
              {MANAGEMENT_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setManagementPref(opt.value)}
                  className={cn(
                    "w-full rounded-xl border px-3 py-2 text-left transition-colors",
                    managementPref === opt.value
                      ? "border-primary bg-primary-soft/50 ring-1 ring-primary/30"
                      : "bg-card hover:border-primary/40",
                  )}
                >
                  <p className="text-sm font-medium">{opt.label}</p>
                  <p className="text-[11px] text-muted-foreground">{opt.hint}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
            <Label className="flex items-center gap-2 text-sm">
              <Volume2 className="size-4 text-teal" /> Spoken voice guidance
            </Label>
            <Switch checked={voiceEnabled} onCheckedChange={setVoiceEnabled} />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => void updatePreferences({ onboarding_completed: true }).then(() => setDialogOpen(false))}>
            Skip for now
          </Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            <Check className="size-4" /> Save & Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
