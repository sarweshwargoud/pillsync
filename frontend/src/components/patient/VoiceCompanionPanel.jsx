import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  History,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { usePreferences } from "@/context/PreferencesContext";
import { getLanguageMeta } from "@/i18n/languages";
import { patientService } from "@/services/patientService";
import { extractErrorMessage } from "@/services/api";
import { formatDateTime } from "@/utils/time";
import { cn } from "@/utils/cn";

const QUICK_PROMPTS = {
  en: [
    "What medicines should I take today?",
    "Did I take my morning medicine?",
    "When is my next medicine?",
    "Which medicine is running low?",
    "I have taken it",
  ],
  te: [
    "నాకు ఈరోజు ఏ మందులు వేసుకోవాలి?",
    "ఉదయం మందు వేసుకున్నానా?",
    "తదుపరి మందు ఎప్పుడు?",
    "మందు వేసుకున్నాను",
  ],
  hi: [
    "आज कौन सी दवाई लेनी है?",
    "सुबह की दवाई ली क्या?",
    "अगली दवाई कब है?",
    "दवाई ले ली",
  ],
};

function Waveform({ active, tone = "primary" }) {
  return (
    <div className="flex h-8 items-center justify-center gap-1" aria-hidden="true">
      {[0.4, 0.85, 0.6, 1, 0.7, 0.9, 0.45].map((h, i) => (
        <span
          key={i}
          className={cn(
            "w-1.5 rounded-full transition-all duration-300",
            tone === "teal" ? "bg-teal" : "bg-primary",
            active ? "animate-pulse" : "opacity-30",
          )}
          style={{
            height: active ? `${Math.round(h * 28)}px` : "6px",
            animationDelay: `${i * 90}ms`,
          }}
        />
      ))}
    </div>
  );
}

export function VoiceCompanionPanel({ compact = false }) {
  const { language, updatePreferences, speak, stopSpeaking, speaking, t, voiceEnabled } = usePreferences();
  const [voiceState, setVoiceState] = useState("IDLE"); // IDLE | LISTENING | PROCESSING | RESPONDING | COMPLETED
  const [messages, setMessages] = useState([]);
  const [historyRows, setHistoryRows] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState("");
  const [micError, setMicError] = useState(null);
  const [lastSpoken, setLastSpoken] = useState(null);
  const recognitionRef = useRef(null);
  const scrollRef = useRef(null);

  const loadHistory = useCallback(async () => {
    try {
      const rows = await patientService.getVoiceHistory(15);
      setHistoryRows(rows || []);
    } catch {
      // ignore offline history read
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      stopSpeaking();
    };
  }, [loadHistory, stopSpeaking]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, voiceState]);

  async function sendTurn(text, extra = {}) {
    const trimmed = (text || "").trim();
    if (!trimmed) return;
    setMicError(null);
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", content: trimmed }]);
    setInput("");
    setVoiceState("PROCESSING");

    try {
      const res = await patientService.voiceInteract({
        transcript: trimmed,
        language,
        ...extra,
      });

      if (res.updated_language) {
        await updatePreferences({ preferred_language: res.updated_language });
      }
      if (res.action_result && !res.action_result.requires_confirmation && !res.action_result.already_recorded && res.action_result.action_type !== "none") {
        window.dispatchEvent(new CustomEvent("pillsync:refresh"));
      }

      const msgObj = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: res.reply,
        spokenText: res.spoken_text || res.reply,
        intent: res.recognized_intent,
        language: res.language,
        action: res.action_result,
        audioBase64: res.audio_base64,
      };
      setMessages((prev) => [...prev, msgObj]);
      setLastSpoken({ text: res.spoken_text || res.reply, language: res.language, audioBase64: res.audio_base64 });

      if (voiceEnabled) {
        setVoiceState("RESPONDING");
        const started = speak(res.spoken_text || res.reply, {
          language: res.language,
          audioBase64: res.audio_base64,
        });
        if (!started) {
          setVoiceState("COMPLETED");
        }
      } else {
        setVoiceState("COMPLETED");
      }
      void loadHistory();
    } catch (err) {
      const msg = extractErrorMessage(err, "Voice request failed. You can continue using the text buttons.");
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: msg, isError: true },
      ]);
      setVoiceState("IDLE");
    }
  }

  useEffect(() => {
    if (!speaking && voiceState === "RESPONDING") {
      setVoiceState("COMPLETED");
    }
  }, [speaking, voiceState]);

  function startListening() {
    setMicError(null);
    stopSpeaking();

    const SpeechRecognition =
      typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
    if (!SpeechRecognition) {
      setMicError("Browser speech recognition is not supported here. Please type your message or pick a quick question below.");
      setVoiceState("IDLE");
      return;
    }

    try {
      const rec = new SpeechRecognition();
      const meta = getLanguageMeta(language);
      rec.lang = meta.bcp47;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      setVoiceState("LISTENING");

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        if (transcript.trim()) {
          void sendTurn(transcript);
        } else {
          setMicError("Could not hear speech clearly. Please try again or type below.");
          setVoiceState("IDLE");
        }
      };

      rec.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setMicError("Microphone permission was denied. Enable mic access in your browser or use the text box below.");
        } else {
          setMicError(`Speech recognition did not succeed (${event.error || "no speech"}). Use text input anytime.`);
        }
        setVoiceState("IDLE");
      };

      rec.onend = () => {
        setVoiceState((cur) => (cur === "LISTENING" ? "IDLE" : cur));
      };

      rec.start();
    } catch {
      setMicError("Could not start microphone. Please use the text box below.");
      setVoiceState("IDLE");
    }
  }

  function stopListening() {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // ignore
    }
    setVoiceState("IDLE");
  }

  const prompts = QUICK_PROMPTS[language] || QUICK_PROMPTS.en;
  const stateLabel =
    voiceState === "LISTENING"
      ? t("voice.listening")
      : voiceState === "PROCESSING"
        ? t("voice.processing")
        : voiceState === "RESPONDING"
          ? t("voice.responding")
          : voiceState === "COMPLETED"
            ? t("voice.completed")
            : t("voice.idle");

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-[210px] flex-1">
          <LanguageSelector
            value={language}
            onChange={(code) => void updatePreferences({ preferred_language: code }).then(() => toast.success("Voice language updated"))}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant={voiceState === "LISTENING" ? "default" : voiceState === "RESPONDING" ? "teal" : "secondary"}>
            {stateLabel}
          </Badge>
          <Button type="button" size="sm" variant="ghost" onClick={() => setShowHistory((s) => !s)} title="Voice transcript history">
            <History className="size-4" />
          </Button>
        </div>
      </div>

      {/* Safety reminder */}
      <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        <span>Answers use only your PillSync records and never prescribe or recommend dosage changes.</span>
      </div>

      {micError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs">{micError}</AlertDescription>
        </Alert>
      )}

      {/* Voice interaction state box */}
      <div className="flex flex-col items-center gap-2 rounded-xl border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="lg"
            variant={voiceState === "LISTENING" ? "destructive" : "default"}
            disabled={voiceState === "PROCESSING"}
            onClick={voiceState === "LISTENING" ? stopListening : startListening}
            className="rounded-full px-6"
          >
            {voiceState === "LISTENING" ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            {voiceState === "LISTENING" ? "Stop Listening" : "Tap to Speak"}
          </Button>

          {speaking && (
            <Button type="button" size="sm" variant="outline" onClick={stopSpeaking}>
              <Square className="size-4" /> {t("action.stopSpeaking")}
            </Button>
          )}
          {lastSpoken && !speaking && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => speak(lastSpoken.text, { language: lastSpoken.language, audioBase64: lastSpoken.audioBase64 })}
            >
              <RotateCcw className="size-4" /> {t("action.repeatResponse")}
            </Button>
          )}
        </div>
        <Waveform active={voiceState === "LISTENING" || voiceState === "RESPONDING"} tone={voiceState === "RESPONDING" ? "teal" : "primary"} />
      </div>

      {/* Optional History Drawer */}
      {showHistory && (
        <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border bg-muted/20 p-2.5 text-xs">
          <p className="font-semibold text-muted-foreground">Recent voice transcripts (no audio recordings stored)</p>
          {historyRows.length === 0 ? (
            <p className="text-muted-foreground">No voice interactions yet.</p>
          ) : (
            historyRows.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 border-b pb-1 last:border-0">
                <span className="truncate">
                  [{h.language}] {h.transcript}
                </span>
                <span className="shrink-0 text-muted-foreground">{formatDateTime(h.created_at)}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Conversation feed */}
      <div className={cn("flex-1 space-y-3 overflow-y-auto rounded-xl border bg-card p-3", compact ? "min-h-[180px]" : "min-h-[260px]")}>
        {messages.length === 0 ? (
          <div className="space-y-2 py-2 text-center">
            <p className="text-sm font-medium text-muted-foreground">Try asking or tapping a prompt:</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {prompts.map((p) => (
                <Button key={p} type="button" size="sm" variant="outline" className="rounded-full text-xs" onClick={() => void sendTurn(p)}>
                  {p}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm",
                  m.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : m.isError
                      ? "border border-destructive/40 bg-danger-soft text-destructive"
                      : "border bg-muted/40 text-foreground",
                )}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.role === "assistant" && !m.isError && (
                  <button
                    type="button"
                    onClick={() => speak(m.spokenText || m.content, { language: m.language, audioBase64: m.audioBase64 })}
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    <Volume2 className="size-3.5" /> Read aloud
                  </button>
                )}
              </div>

              {/* Disambiguation confirmation buttons for voice-triggered dose logs */}
              {m.action?.requires_confirmation && Array.isArray(m.action.candidates) && (
                <div className="flex flex-wrap gap-1.5">
                  {m.action.candidates.map((c) => (
                    <Button
                      key={`${c.medication_id}_${c.scheduled_for}`}
                      type="button"
                      size="sm"
                      variant="success"
                      onClick={() =>
                        void sendTurn(`Confirm ${m.action.action_type} for ${c.medication_name}`, {
                          confirm_action: true,
                          target_medication_id: c.medication_id,
                          target_scheduled_for: c.scheduled_for,
                        })
                      }
                    >
                      <Check className="size-3.5" /> {c.medication_name} ({c.time_str})
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={scrollRef} />
      </div>

      {/* Text input fallback */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendTurn(input);
        }}
        className="flex gap-2"
      >
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("voice.placeholder")}
          disabled={voiceState === "PROCESSING"}
        />
        <Button type="submit" disabled={voiceState === "PROCESSING" || !input.trim()} aria-label="Send message">
          <Send className="size-4" />
        </Button>
      </form>
    </div>
  );
}
