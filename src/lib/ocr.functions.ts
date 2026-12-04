import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { extractPrescription, type PrescriptionExtraction } from "./ocr.server";

export type ScanResult =
  | { ok: true; extraction: PrescriptionExtraction }
  | { ok: false; error: string; extraction?: PrescriptionExtraction };

export const scanPrescriptionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ prescriptionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ScanResult> => {
    const sb = context.supabase;
    const { data: rx, error } = await sb
      .from("prescriptions")
      .select("*")
      .eq("id", data.prescriptionId)
      .eq("patient_id", context.userId)
      .maybeSingle();
    if (error || !rx || !rx.file_path) return { ok: false, error: "Prescription file not found." };

    await sb.from("prescriptions").update({ verification_status: "processing", error_message: null }).eq("id", rx.id);

    const { data: blob, error: dErr } = await sb.storage.from("patient-files").download(rx.file_path);
    if (dErr || !blob) {
      await sb.from("prescriptions").update({ verification_status: "failed", error_message: "File could not be opened" }).eq("id", rx.id);
      return { ok: false, error: "We couldn't open the uploaded file. Please upload it again." };
    }

    let extraction: PrescriptionExtraction;
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      extraction = await extractPrescription(bytes, rx.mime_type ?? blob.type ?? "image/jpeg", rx.file_name ?? "prescription");
    } catch (e) {
      console.error("[ocr] extraction failed", e);
      await sb.from("prescriptions").update({ verification_status: "failed", error_message: "Recognition service failed" }).eq("id", rx.id);
      return { ok: false, error: "The recognition service couldn't process this file right now. Please try again, or add the medicines manually." };
    }

    const usable = extraction.is_prescription && extraction.medicines.length > 0 && extraction.legibility !== "unreadable";
    await sb
      .from("prescriptions")
      .update({
        verification_status: usable ? "needs_review" : "failed",
        extracted_text: extraction.raw_text.slice(0, 20000),
        extracted_data: extraction as unknown as Json,
        error_message: usable ? null : "No medicines could be identified",
      })
      .eq("id", rx.id);

    if (!usable) {
      return {
        ok: false,
        error: !extraction.is_prescription
          ? "This doesn't look like a prescription or medicine label. Try a clearer photo, or add the medicine manually."
          : "We couldn't identify any medicines clearly enough. Try a sharper, well-lit photo, or add them manually.",
        extraction,
      };
    }
    return { ok: true, extraction };
  });
