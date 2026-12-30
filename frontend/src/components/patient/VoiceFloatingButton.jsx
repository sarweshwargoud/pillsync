import { useState } from "react";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { VoiceCompanionPanel } from "@/components/patient/VoiceCompanionPanel";
import { usePreferences } from "@/context/PreferencesContext";

export function VoiceFloatingButton() {
  const [open, setOpen] = useState(false);
  const { t, seniorMode } = usePreferences();

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open PillSync Voice Assistant"
        className={
          seniorMode
            ? "fixed bottom-5 right-5 z-40 h-16 gap-2.5 rounded-full bg-gradient-brand px-6 text-base font-bold text-primary-foreground shadow-elevated hover:opacity-95 no-print"
            : "fixed bottom-5 right-5 z-40 h-13 gap-2 rounded-full bg-gradient-brand px-4 sm:px-5 text-sm font-semibold text-primary-foreground shadow-elevated hover:opacity-95 no-print"
        }
      >
        <Mic className={seniorMode ? "size-6" : "size-5"} />
        <span className={seniorMode ? undefined : "max-sm:sr-only"}>{t("nav.assistant")}</span>
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>PillSync Voice Companion</SheetTitle>
            <SheetDescription>Speak or type in Telugu, Hindi, English, or other supported languages.</SheetDescription>
          </SheetHeader>
          <div className="mt-3 min-h-0 flex-1">
            <VoiceCompanionPanel compact />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
