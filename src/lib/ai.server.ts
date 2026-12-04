import { streamResponse } from "@lovable.dev/ai-gateway";
import type { ResponsesInputItem } from "@lovable.dev/ai-gateway";

export const AI_MODEL = "openai/gpt-6-astra" as const;

/** Streams a Responses call to the end on the server and returns the final text. */
export async function runText(args: {
  instructions: string;
  input: ResponsesInputItem[];
  format?: { name: string; schema: Record<string, unknown> };
}): Promise<string> {
  const stream = await streamResponse({
    model: AI_MODEL,
    instructions: args.instructions,
    input: args.input,
    reasoning: { effort: "low" },
    ...(args.format
      ? { text: { format: { type: "json_schema", name: args.format.name, schema: args.format.schema, strict: true } } }
      : {}),
  });
  let text = "";
  let done: string | null = null;
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") text += ev.delta;
    else if (ev.type === "response.output_text.done") done = ev.text;
  }
  return done ?? text;
}
