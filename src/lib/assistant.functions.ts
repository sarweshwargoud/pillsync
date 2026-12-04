import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildPatientContext, ASSISTANT_INSTRUCTIONS } from "./assistant.server";
import { runText } from "./ai.server";

const schema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(2000) }))
    .min(1)
    .max(20),
});

export const askAssistantFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: isPatient } = await sb.rpc("has_role", { _user_id: context.userId, _role: "patient" });
    if (!isPatient) throw new Error("The health assistant is available to patients only.");
    const summary = await buildPatientContext(sb, context.userId);
    try {
      const reply = await runText({
        instructions: `${ASSISTANT_INSTRUCTIONS}\n\nPATIENT RECORDS (authorised data for this signed-in patient only):\n${summary}`,
        input: data.messages.map((m) =>
          m.role === "user"
            ? { role: "user" as const, content: [{ type: "input_text" as const, text: m.content }] }
            : { role: "assistant" as const, content: m.content },
        ),
      });
      return { reply: reply.trim() || "I'm sorry, I couldn't produce an answer. Please try rephrasing." };
    } catch (e) {
      console.error("[assistant] failed", e);
      return { reply: "", error: "The assistant is unavailable right now. Please try again in a moment." };
    }
  });
