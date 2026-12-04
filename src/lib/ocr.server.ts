import { runText } from "./ai.server";

const FREQS = ["once_daily", "twice_daily", "three_times_daily", "four_times_daily", "weekly", "as_needed", "custom", "unknown"];
const FOODS = ["before_food", "after_food", "with_food", "empty_stomach", "any", "unknown"];
const FIELDS = ["name", "dosage", "dose_quantity", "quantity", "frequency", "duration", "food_instructions"];

const nullable = (type: string) => ({ type: [type, "null"] });

export const PRESCRIPTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_prescription", "legibility", "prescriber", "prescription_date", "patient_name", "raw_text", "medicines"],
  properties: {
    is_prescription: { type: "boolean", description: "True if the image shows a prescription, medicine label or medicine packaging." },
    legibility: { type: "string", enum: ["clear", "partly_unclear", "unreadable"] },
    prescriber: nullable("string"),
    prescription_date: nullable("string"),
    patient_name: nullable("string"),
    raw_text: { type: "string", description: "All readable text, transcribed verbatim." },
    medicines: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "dosage", "dose_quantity", "quantity", "frequency", "times_per_day", "duration_days", "food_instructions", "instructions", "uncertain_fields"],
        properties: {
          name: { type: "string" },
          dosage: { type: "string", description: "Strength such as '500 mg'. Empty string if not shown." },
          dose_quantity: { ...nullable("number"), description: "Units per intake, e.g. 1 tablet." },
          quantity: { ...nullable("number"), description: "Total units dispensed, if written." },
          frequency: { type: "string", enum: FREQS },
          times_per_day: nullable("number"),
          duration_days: nullable("number"),
          food_instructions: { type: "string", enum: FOODS },
          instructions: { type: "string", description: "Other directions as written, e.g. 'at bedtime'." },
          uncertain_fields: { type: "array", items: { type: "string", enum: FIELDS } },
        },
      },
    },
  },
} as const;

export interface ExtractedMedicine {
  name: string;
  dosage: string;
  dose_quantity: number | null;
  quantity: number | null;
  frequency: string;
  times_per_day: number | null;
  duration_days: number | null;
  food_instructions: string;
  instructions: string;
  uncertain_fields: string[];
}

export interface PrescriptionExtraction {
  is_prescription: boolean;
  legibility: "clear" | "partly_unclear" | "unreadable";
  prescriber: string | null;
  prescription_date: string | null;
  patient_name: string | null;
  raw_text: string;
  medicines: ExtractedMedicine[];
}

const INSTRUCTIONS = `You read medical prescriptions and medicine labels for a medication-reminder app.
Transcribe only what is actually visible. Never guess or invent a medicine name, strength, quantity or direction.
If a value is not written, use null (or an empty string for text, "unknown" for enums).
List a field in uncertain_fields whenever the handwriting or print is unclear, abbreviated ambiguously, or partly hidden.
Expand common abbreviations only when unambiguous: OD/QD = once_daily, BD/BID = twice_daily, TDS/TID = three_times_daily, QID = four_times_daily, PRN = as_needed, AC = before_food, PC = after_food, HS = at bedtime.
If the image is not a prescription or medicine label, set is_prescription to false and return an empty medicines list.`;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function extractPrescription(bytes: Uint8Array, mime: string, fileName: string): Promise<PrescriptionExtraction> {
  const b64 = toBase64(bytes);
  const filePart =
    mime === "application/pdf"
      ? ({ type: "input_file", filename: fileName || "prescription.pdf", file_data: `data:application/pdf;base64,${b64}` } as const)
      : ({ type: "input_image", image_url: `data:${mime};base64,${b64}`, detail: "high" } as const);
  const text = await runText({
    instructions: INSTRUCTIONS,
    input: [
      {
        role: "user",
        content: [{ type: "input_text", text: "Extract the prescription details from this file." }, filePart],
      },
    ],
    format: { name: "prescription_extraction", schema: PRESCRIPTION_SCHEMA as unknown as Record<string, unknown> },
  });
  return JSON.parse(text) as PrescriptionExtraction;
}
