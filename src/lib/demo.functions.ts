import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ensureDemoAccounts } from "./demo.server";

const tzSchema = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Invalid time zone");

/** Public on purpose: it only ever touches the fixed, publicly documented demo accounts. */
export const ensureDemoAccountsFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ timezone: tzSchema }).parse(d))
  .handler(async ({ data }) => ensureDemoAccounts(data.timezone));
