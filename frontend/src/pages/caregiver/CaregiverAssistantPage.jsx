import { useEffect, useState } from "react";
import { Bot, Send, ShieldCheck, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { SectionCard } from "@/components/app/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { caregiverService } from "@/services/caregiverService";
import { extractErrorMessage } from "@/services/api";
import { cn } from "@/utils/cn";

const SUGGESTIONS = [
  "Which patients have unconfirmed doses?",
  "Which medicines need refilling this week?",
  "Summarize today's medication activity.",
  "Which patients require follow-up?",
];

export function CaregiverAssistantPage() {
  const [summary, setSummary] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void caregiverService.getSummary().then(setSummary).catch(() => {});
  }, []);

  async function ask(text) {
    const q = (text || "").trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", content: q }]);
    setInput("");
    setBusy(true);
    try {
      const res = await caregiverService.askAssistant(q);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", content: res.reply }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: extractErrorMessage(e, "Failed to query caregiver assistant"), isError: true },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caregiver AI Assistant"
        description="Ask about unconfirmed doses, refills, adherence history, and daily summaries strictly across your assigned patients."
      />

      {summary && (
        <SectionCard
          title="Today's Smart Summary"
          action={<Badge variant="secondary">{summary.patients?.length || 0} patients</Badge>}
        >
          <p className="flex items-start gap-2 text-sm font-medium text-foreground">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
            {summary.summary_text}
          </p>
          {summary.patients?.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {summary.patients.map((p) => (
                <li key={p.patient_id} className="rounded-lg border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold text-foreground">{p.patient_name}</p>
                  <p className="mt-0.5 text-muted-foreground">{p.sentence}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      <SectionCard>
        <div className="mb-3 flex items-center gap-2 rounded-lg border bg-primary-soft/30 px-3 py-2 text-xs text-primary">
          <ShieldCheck className="size-4 shrink-0" />
          Scoped strictly to patients actively assigned to you. Does not modify prescriptions or dosages.
        </div>

        <div className="min-h-[260px] max-h-[420px] space-y-3 overflow-y-auto rounded-xl border bg-background p-4">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <Bot className="size-10 text-primary" />
              <p className="text-sm font-medium">Ask anything about your assigned patients&apos; schedules or refills</p>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} type="button" size="sm" variant="outline" className="rounded-full" onClick={() => void ask(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : m.isError
                        ? "bg-danger-soft text-destructive"
                        : "border bg-muted/40",
                  )}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="mt-3 flex gap-2"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about unconfirmed doses, refills, or a patient's history..."
            disabled={busy}
          />
          <Button type="submit" disabled={busy || !input.trim()}>
            <Send className="size-4" />
          </Button>
        </form>
      </SectionCard>
    </div>
  );
}
