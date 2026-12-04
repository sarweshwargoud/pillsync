import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldAlert } from "lucide-react";
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, type PromptInputMessage } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { askAssistantFn } from "@/lib/assistant.functions";

export const Route = createFileRoute("/_authenticated/patient/assistant")({
  component: AssistantPage,
});

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = ["What do I need to take today?", "Which medicines are running low?", "How was my adherence this week?", "When is my next dose?"];

function AssistantMark({ className = "size-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="var(--teal)" />
      <rect x="9" y="14" width="22" height="12" rx="6" fill="var(--teal-foreground)" opacity="0.95" />
      <path d="M11 20h5l2-4 3 8 2-4h6" fill="none" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AssistantPage() {
  const ask = useServerFn(askAssistantFn);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<"ready" | "submitted" | "error">("ready");
  const [text, setText] = useState("");

  async function send(content: string) {
    const trimmed = content.trim();
    if (!trimmed || status === "submitted") return;
    const next: ChatMessage[] = [...messages, { id: crypto.randomUUID(), role: "user", content: trimmed }];
    setMessages(next);
    setText("");
    setStatus("submitted");
    try {
      const res = await ask({ data: { messages: next.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 2000) })) } });
      if ("error" in res && res.error) {
        setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: `⚠️ ${res.error}` }]);
        setStatus("error");
        return;
      }
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: res.reply }]);
      setStatus("ready");
    } catch {
      setMessages((m) => [...m, { id: crypto.randomUUID(), role: "assistant", content: "⚠️ Something went wrong. Please try again." }]);
      setStatus("error");
    }
  }

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[520px] flex-col">
      <PageHeader title="Health Assistant" description="Ask about your schedule, history, refills and adherence. Answers use only your PillSync records." />
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        The assistant is not medical advice. It won't prescribe, diagnose or suggest dose changes — always check with your doctor or pharmacist.
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-card">
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mx-auto w-full max-w-3xl">
            {messages.length === 0 ? (
              <ConversationEmptyState icon={<AssistantMark className="size-14" />} title="Hi! I'm your PillSync assistant" description="I can answer questions about your own medicines and records.">
                <div className="flex flex-col items-center gap-3">
                  <AssistantMark className="size-14" />
                  <div>
                    <h3 className="text-base font-semibold">Hi! I'm your PillSync assistant</h3>
                    <p className="text-sm text-muted-foreground">I can answer questions about your own medicines and records.</p>
                  </div>
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <Button key={s} variant="outline" size="sm" className="rounded-full" onClick={() => void send(s)}>
                        {s}
                      </Button>
                    ))}
                  </div>
                </div>
              </ConversationEmptyState>
            ) : (
              messages.map((m) => (
                <Message key={m.id} from={m.role}>
                  {m.role === "assistant" && <AssistantMark className="size-7" />}
                  <MessageContent className="group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground">
                    {m.role === "assistant" ? <MessageResponse>{m.content}</MessageResponse> : <p className="whitespace-pre-wrap">{m.content}</p>}
                  </MessageContent>
                </Message>
              ))
            )}
            {status === "submitted" && (
              <Message from="assistant">
                <AssistantMark className="size-7" />
                <MessageContent>
                  <Shimmer>Checking your records…</Shimmer>
                </MessageContent>
              </Message>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
        <div className="border-t p-3">
          <div className="mx-auto max-w-3xl">
            <PromptInput onSubmit={(msg: PromptInputMessage) => void send(msg.text)}>
              <PromptInputTextarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about your medicines…" maxLength={2000} />
              <PromptInputFooter className="justify-end">
                <PromptInputSubmit status={status === "submitted" ? "submitted" : status === "error" ? "error" : "ready"} disabled={!text.trim() || status === "submitted"} />
              </PromptInputFooter>
            </PromptInput>
          </div>
        </div>
      </div>
    </div>
  );
}
