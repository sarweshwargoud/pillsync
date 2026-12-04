create or replace function public.audit_system_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'settings_updated', 'system', null, jsonb_build_object(
    'missed_dose_grace_minutes', new.missed_dose_grace_minutes,
    'reminder_window_minutes', new.reminder_window_minutes,
    'low_stock_alerts_enabled', new.low_stock_alerts_enabled,
    'expiry_alerts_enabled', new.expiry_alerts_enabled,
    'caregiver_missed_alerts_enabled', new.caregiver_missed_alerts_enabled));
  return new;
end $$;
create trigger system_settings_audit after update on public.system_settings
for each row execute function public.audit_system_settings();
