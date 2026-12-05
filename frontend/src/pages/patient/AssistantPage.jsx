import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { VoiceCompanionPanel } from "@/components/patient/VoiceCompanionPanel";
import { usePreferences } from "@/context/PreferencesContext";

export function AssistantPage() {
  const { t } = usePreferences();

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.assistant")}
        description="Speak or type in Telugu, Hindi, English, Tamil, Kannada or Malayalam to check schedules, refills, history, or confirm doses."
      />
      <SectionCard className="min-h-[560px]">
        <div className="h-[calc(100vh-14rem)] min-h-[500px]">
          <VoiceCompanionPanel />
        </div>
      </SectionCard>
    </div>
  );
}
