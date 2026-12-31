import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp, AudioLines, CalendarDays, Check, Clock3, History, Mic, MicOff, PackageOpen,
  Pill, ShieldCheck, SlidersHorizontal, Square, SquarePen, Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { LanguageSelector } from "@/components/patient/LanguageSelector";
import { ChatHistory } from "@/components/patient/ChatHistory";
import { useReplyVoice } from "@/components/patient/useReplyVoice";
import { usePreferences } from "@/context/PreferencesContext";
import { getLanguageMeta } from "@/i18n/languages";
import { patientService } from "@/services/patientService";
import { caregiverService } from "@/services/caregiverService";
import { chatService } from "@/services/chatService";
import { extractErrorMessage } from "@/services/api";
import { createDictation } from "@/utils/dictation";
import { cn } from "@/utils/cn";

const QUICK_PROMPTS = {
  en: [
    "What medicines should I take today?",
    "Did I take my morning medicine?",
    "When is my next medicine?",
    "Which medicine is running low?",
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

const CARE_PROMPTS = [
  "Summarize today's medication activity.",
  "Which patients have unconfirmed doses?",
  "Which medicines need refilling this week?",
  "Which patients require follow-up?",
];
const ICONS = [CalendarDays, Pill, Clock3, PackageOpen];

export function VoiceCompanionPanel({ compact = false, caregiver = false }) {
  const role = caregiver ? "caregiver" : "patient";
  const { language, updatePreferences, t, voiceEnabled } = usePreferences();
  const voice = useReplyVoice();
  const [auto, setAuto] = useState(voiceEnabled && !caregiver);
  const [voiceState, setVoiceState] = useState("IDLE");
  const [chats, setChats] = useState([]);
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [transcripts, setTranscripts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [micError, setMicError] = useState(null);
  const [handsFree, setHandsFree] = useState(false);
  const [preview, setPreview] = useState("");
  const [review, setReview] = useState(false);
  const recognitionRef = useRef(null);
  const sending = useRef(false);
  const limit = caregiver ? 1000 : 2000;
  const draft = preview ? [input.trimEnd(), preview].filter(Boolean).join(" ") : input;
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const mounted = useRef(false);
  const processing = voiceState === "PROCESSING";
  const listening = voiceState === "LISTENING";
  const busy = processing || listening || editing || loading;
  const prompts = caregiver ? CARE_PROMPTS : QUICK_PROMPTS[language] || QUICK_PROMPTS.en;
  const title = chats.find((chat) => chat.id === selected)?.title;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const history = await chatService.list(role);
      setChats(history);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    mounted.current = true;
    void load();
    if (caregiver) caregiverService.getSummary().then(setSummary).catch(() => {});
    else patientService.getVoiceHistory(15).then(setTranscripts).catch(() => {});
    return () => {
      mounted.current = false;
      recognitionRef.current?.cancel();
      recognitionRef.current = null;
    };
  }, [load, caregiver]);

  useEffect(() => {
    const feed = scrollRef.current;
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, [messages, processing]);

  function select(chat) {
    voice.stop();
    setReview(false);
    setSelected(chat?.id ?? null);
    setMessages(chat?.messages ?? []);
    setInput("");
    setMicError(null);
    setDrawer(false);
    setVoiceState("IDLE");
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }

  async function edit(id, newTitle) {
    setEditing(true);
    try {
      if (newTitle) {
        await chatService.rename(role, id, newTitle);
        setChats((prev) => prev.map((item) => item.id === id ? { ...item, title: newTitle } : item));
      } else {
        await chatService.remove(role, id);
        setChats((prev) => prev.filter((item) => item.id !== id));
        if (selected === id) select(null);
      }
      return true;
    } catch (error) {
      toast.error(extractErrorMessage(error));
      return false;
    } finally {
      setEditing(false);
    }
  }

  async function sendTurn(text, extra = {}) {
    const trimmed = text.trim();
    if (!trimmed || sending.current || recognitionRef.current || editing || loading || !mounted.current) return;
    if (trimmed.length > limit) {
      setMicError(`Shorten the message to ${limit} characters before sending.`);
      return;
    }
    sending.current = true;
    setReview(false);
    voice.stop();
    setMicError(null);
    const id = selected || crypto.randomUUID();
    const next = [...messages, { role: "user", content: trimmed }];
    setSelected(id);
    setMessages(next);
    setInput("");
    setVoiceState("PROCESSING");
    const previous = messages.filter((m) => m.role === "user").slice(-3).map((m) => m.content.slice(0, 2000));
    try {
      const res = caregiver
        ? await caregiverService.askAssistant(trimmed, id, previous)
        : await patientService.voiceInteract({
            transcript: trimmed, language, chat_id: id, previous_questions: previous, ...extra,
          });
      if (res.action_result && !res.action_result.requires_confirmation && !res.action_result.already_recorded && res.action_result.action_type !== "none") {
        window.dispatchEvent(new CustomEvent("pillsync:refresh"));
      }
      if (!mounted.current) return;
      if (res.updated_language) void updatePreferences({ preferred_language: res.updated_language });
      const answer = {
        role: "assistant", content: res.reply, spokenText: res.spoken_text || res.reply,
        language: res.language || "en",
      };
      const updated = new Date().toISOString();
      setMessages([...next, { ...answer, action: res.action_result }]);
      if (res.chat_saved) {
        // Never restore buttons for past dose actions.
        const saved = {
          id, title: title || trimmed.slice(0, 80), updated,
          messages: [...(chats.find((c) => c.id === id)?.messages || []), next.at(-1), answer].slice(-100),
        };
        setChats((prev) => [saved, ...prev.filter((c) => c.id !== id)].slice(0, 50));
      } else {
        toast.warning("Reply received, but this turn could not be saved to history.");
      }
      if (!caregiver) setTranscripts((prev) => [{ id: updated, transcript: trimmed, created_at: updated }, ...prev].slice(0, 15));
      if (auto) void voice.play(answer);
    } catch (err) {
      setMessages([...next, { role: "assistant", content: extractErrorMessage(err, "Could not reach the assistant."), isError: true }]);
    } finally {
      sending.current = false;
      setVoiceState("IDLE");
    }
  }

  function startListening() {
    if (busy || sending.current || recognitionRef.current) return;
    setMicError(null);
    setReview(false);
    voice.stop();
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicError("Speech recognition is unavailable in this browser. You can still type your question.");
      return;
    }

    try {
      const rec = new SpeechRecognition();
      rec.lang = getLanguageMeta(language).bcp47;
      const session = createDictation(rec, {
        // Never auto-submit a draft the user was already editing.
        autoSend: handsFree && !input.trim(),
        onPreview: setPreview,
        onFinish: ({ text, send, error }) => {
          if (!mounted.current || recognitionRef.current !== session) return;
          recognitionRef.current = null;
          setVoiceState("IDLE");
          setPreview("");
          if (error === "not-allowed" || error === "service-not-allowed") {
            setMicError("Microphone access was denied. Allow microphone access or type your question.");
          } else if (!text) {
            setMicError("No speech captured. Try again or type your question.");
          } else if (error) {
            setMicError("Listening stopped. Check the draft before sending.");
          }
          if (!text) return;
          const message = [input.trimEnd(), text].filter(Boolean).join(" ");
          if (send && message.length <= limit) {
            void sendTurn(message);
          } else {
            setInput(message);
            setReview(true);
          }
        },
      });
      recognitionRef.current = session;
      setVoiceState("LISTENING");
      session.start();
    } catch {
      recognitionRef.current?.cancel();
      recognitionRef.current = null;
      setVoiceState("IDLE");
      setMicError("Could not start the microphone. Please type your question.");
    }
  }

  function cancelListening() {
    recognitionRef.current?.cancel();
    recognitionRef.current = null;
    setPreview("");
    setVoiceState("IDLE");
  }

  function submitMessage(event) {
    event.preventDefault();
    if (recognitionRef.current) {
      recognitionRef.current.stop(true);
    } else if (!busy) {
      void sendTurn(input);
    }
  }

  const history = <ChatHistory
    chats={chats} selected={selected} busy={busy} loading={loading} failed={failed}
    onRetry={load} onSelect={select} onEdit={edit} transcripts={transcripts}
  />;

  return (
    <div className="flex min-h-0 h-full flex-1 overflow-hidden">
      {!compact && <aside aria-label="Chat history" className="hidden w-60 shrink-0 border-r bg-muted/40 lg:block xl:w-64">{history}</aside>}
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="flex w-[min(88vw,20rem)] flex-col gap-1 p-0 pt-4">
          <SheetTitle className="px-4">Chat history</SheetTitle>
          <SheetDescription className="sr-only">Search and manage your conversations.</SheetDescription>
          <div className="min-h-0 flex-1">{history}</div>
        </SheetContent>
      </Sheet>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className={cn("flex shrink-0 items-center gap-2 border-b py-2.5", compact ? "px-0" : "px-3 md:px-5")}>
          <Button size="icon-sm" variant="ghost" aria-label="Open chat history" disabled={listening} className={cn(!compact && "lg:hidden")} onClick={() => setDrawer(true)}>
            <History />
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title || (caregiver ? "Caregiver assistant" : t("nav.assistant"))}</h1>
          {compact && <LanguageSelector compact value={language} onChange={(code) => void updatePreferences({ preferred_language: code })} className="px-2 [&>span]:hidden" />}
          <Button variant="ghost" size="icon-sm" aria-label="Start new conversation" className={cn(!compact && "lg:hidden")} disabled={busy} onClick={() => select(null)}><SquarePen /></Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" aria-label="Voice settings" className="rounded-full px-2.5">
                <SlidersHorizontal /> {voice.natural ? "ElevenLabs" : "Voice"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[min(19rem,90vw)] space-y-3 text-sm" align="end">
              <h2 className="font-semibold">Voice settings</h2>
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-primary" checked={auto} disabled={processing} onChange={(e) => { setAuto(e.target.checked); voice.stop(); }} />
                Read replies automatically
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-primary" checked={handsFree} disabled={listening} onChange={(e) => setHandsFree(e.target.checked)} />
                {t("voice.handsFree")}
              </label>
              <div className="space-y-2 border-t pt-3">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-primary" disabled={!voice.available || processing} checked={voice.natural} onChange={(e) => voice.choose(e.target.checked)} />
                  Natural voice with ElevenLabs
                </label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {voice.available ? "When enabled, reply text, including any health details, goes to ElevenLabs for playback. This choice lasts until you leave this chat page." : "ElevenLabs is unavailable. You can still use your browser voice."}
                </p>
                {voice.available && (
                  <>
                    <Button type="button" variant="soft" size="sm" className="w-full rounded-full"
                      onClick={voice.testElevenLabs} disabled={busy || voice.playing}>
                      <Volume2 /> Test ElevenLabs
                    </Button>
                    <p role="status" className="text-xs leading-relaxed text-muted-foreground">
                      {voice.testStatus || "Plays a short English sample without using your chat."}
                    </p>
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!messages.length ? (
            <div className={cn("mx-auto flex min-h-full max-w-[38rem] flex-col items-center justify-center py-6 text-center animate-page-in", !compact && "px-5 sm:px-8")}>
              <div className="relative mb-5 grid size-14 place-items-center rounded-full bg-gradient-brand text-primary-foreground shadow-card ring-8 ring-primary-soft/70">
                <AudioLines className="size-7" />
              </div>
              <h2 className={cn("font-serif font-medium tracking-tight text-primary", compact ? "text-2xl" : "text-3xl sm:text-[2.5rem] sm:leading-tight")}>
                {caregiver ? "Who needs your attention?" : "How can I help today?"}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {caregiver ? "Ask about your assigned patients and their schedules." : "Ask about your medicines, doses or refills. Type or use the mic."}
              </p>
              {summary && <details className="mt-4 w-full rounded-xl bg-primary-soft/50 px-4 py-3 text-left text-sm">
                <summary className="cursor-pointer font-medium text-primary">Today’s summary · {summary.patients?.length || 0} patients</summary>
                <p className="mt-2">{summary.summary_text}</p>
                {summary.patients?.map((patient) => <p className="mt-2" key={patient.patient_id}>{patient.sentence}</p>)}
              </details>}
              <div className={cn("mt-6 grid w-full gap-2.5 text-left", !compact && "sm:grid-cols-2")}>
                {prompts.slice(0, 4).map((prompt, i) => {
                  const Icon = ICONS[i];
                  return (
                    <button type="button" key={prompt} disabled={busy} onClick={() => void sendTurn(prompt)}
                      className="flex cursor-pointer items-center gap-3 rounded-2xl border bg-card p-3 text-left text-sm font-medium shadow-xs transition hover:border-primary/40 hover:shadow-card motion-safe:hover:-translate-y-0.5 disabled:opacity-60 sm:p-4">
                      <Icon className="size-[18px] shrink-0 text-primary" />{prompt}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div role="log" aria-label="Conversation" className={cn("mx-auto max-w-3xl space-y-7 py-6", !compact && "px-4 sm:px-8")}>
              {messages.map((m, index) => m.role === "user" ? (
                <p key={index} className="ml-auto w-fit max-w-[88%] rounded-3xl rounded-br-md bg-primary px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-primary-foreground [overflow-wrap:anywhere]">{m.content}</p>
              ) : (
                <div key={index} className="flex items-start gap-3 animate-page-in">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><AudioLines className="size-[18px]" /></span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="pt-1 text-sm font-semibold text-primary">PillSync</p>
                    <p className={cn("text-[0.96rem] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]", m.isError && "text-destructive")}>{m.content}</p>
                    {!m.isError && <Button size="sm" variant="ghost" className="-ml-2 gap-1.5 px-2 text-muted-foreground" disabled={processing || listening} onClick={() => void voice.play(m)}>
                      <Volume2 /> Read aloud
                    </Button>}
                    {index === messages.length - 1 && m.action?.requires_confirmation && (
                      <div className="flex flex-wrap gap-2">
                        {m.action.candidates?.map((c) => (
                          <Button key={c.medication_id + c.scheduled_for} size="sm" disabled={busy} className="h-auto whitespace-normal" onClick={() =>
                            void sendTurn(`Confirm ${m.action.action_type} for ${c.medication_name}`, {
                              confirm_action: true, target_medication_id: c.medication_id, target_scheduled_for: c.scheduled_for,
                            })
                          }><Check />{c.medication_name} ({c.time_str})</Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {processing && <p role="status" className="flex items-center gap-2 text-sm text-primary"><AudioLines className="size-5 motion-safe:animate-pulse" /> {t("voice.processing")}</p>}
            </div>
          )}
        </div>

        <div className={cn("mx-auto w-full max-w-3xl shrink-0 pt-2", !compact && "px-3 pb-3 sm:px-7 sm:pb-5")}>
          {listening && (
            <div className="mb-2 flex items-center justify-center gap-2 text-xs text-primary">
              <AudioLines className="size-4 shrink-0 motion-safe:animate-pulse" />
              <span role="status">{handsFree && !input.trim() ? t("voice.autoListening") : t("voice.recording")}</span>
              <Button type="button" size="sm" variant="ghost" onClick={cancelListening}>{t("voice.cancel")}</Button>
            </div>
          )}
          {draft.length > limit ? (
            <p role="alert" className="mb-2 text-center text-xs text-destructive">Shorten the message to {limit} characters before sending.</p>
          ) : review && !micError && <p role="status" className="mb-2 text-center text-xs text-primary">{t("voice.review")}</p>}
          {(micError || voice.notice) && <p role="status" className="mb-2 text-center text-xs text-muted-foreground">{micError || voice.notice}</p>}
          {voice.playing && <div className="mb-2 flex justify-center">
            <Button size="sm" variant="soft" className="rounded-full" onClick={voice.stop}>
              <Square className="fill-current" /> {voice.loading ? "Cancel voice" : t("action.stopSpeaking")}
            </Button>
          </div>}
          <form className="flex items-end gap-2 rounded-[1.65rem] border border-primary/20 bg-card p-2 shadow-card transition focus-within:border-primary/50 focus-within:ring-3 focus-within:ring-primary/10"
            onSubmit={submitMessage}>
            <textarea ref={inputRef} value={draft} readOnly={listening} rows={1} maxLength={limit} aria-label="Message PillSync" placeholder={listening ? t("voice.listening") : t("voice.placeholder")}
              className="max-h-32 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 pl-3 text-base leading-6 outline-none [field-sizing:content] placeholder:text-muted-foreground"
              onChange={(e) => { setReview(false); setMicError(null); setInput(e.target.value); }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
            />
            <Button type="button" size="icon-lg" aria-label={listening ? "Stop listening" : "Speak a question"} disabled={processing || loading || editing}
              variant={listening ? "destructive" : "soft"} className={cn("shrink-0 rounded-full", listening && "motion-safe:animate-pulse")} onClick={listening ? () => recognitionRef.current?.stop() : startListening}>
              {listening ? <MicOff /> : <Mic />}
            </Button>
            <Button type="submit" size="icon-lg" disabled={processing || editing || loading || !draft.trim() || draft.length > limit || (listening && !preview)} aria-label="Send message" className="shrink-0 rounded-full"><ArrowUp /></Button>
          </form>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0" /> {caregiver ? "Only active patient assignments are available." : "Check important details with your clinician before changing a dose."}
          </p>
        </div>
      </section>
    </div>
  );
}
