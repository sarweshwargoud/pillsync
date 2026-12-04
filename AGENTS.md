<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Roles live in `public.user_roles` (enum patient/caregiver/admin), checked with `has_role()`; sign-up can only self-assign patient or caregiver. Why: prevents privilege escalation.
- Clinical tables (medications, schedules, dose_logs, stock_adjustments, prescriptions) are readable by the owner patient and actively assigned caregivers only; admins get aggregates via `admin_platform_stats()`. Why: admins must not casually read medical records.
- Caregivers never write clinical data; their only write is a stock adjustment when the assignment has `can_manage_stock`. Why: dosage/prescription changes need the patient.
- Stock changes go through `stock_adjustments` inserts and dose-log triggers, never direct `quantity_available` updates. Why: keeps refill history and stock consistent.
- Dose records are unique per (medication_id, scheduled_for); a dose instant is local date + schedule time in the schedule's IANA time zone, computed identically in SQL and `src/lib/time.ts`. Why: no duplicate doses, client and reminder engine agree.
- Reminders, missed-dose marking, low-stock and expiry alerts run in SQL `process_medication_reminders()` via pg_cron, deduped by `notifications.dedupe_key`. Why: must work with the browser closed.
- Adherence = taken ÷ (taken + missed) over doses already due (`src/lib/adherence.ts`); refill prediction is plain arithmetic in `src/lib/refill.ts`. Why: transparent, testable rules.
- AI calls (prescription reading, assistant) run only in server functions via `src/lib/ai.server.ts`; scan results always need user confirmation before becoming medicines. Why: no fake or unconfirmed OCR.
- Demo accounts are provisioned by `ensureDemoAccountsFn` and filled by SQL `seed_demo_data()` (service role only); demo profiles have `is_demo`. Why: demo data stays separate and resettable.
- Pages under `src/routes/_authenticated/` (ssr: false) gate on session; `patient.tsx`, `caregiver.tsx`, `admin.tsx` layouts gate on role. Why: one gate per concern.
