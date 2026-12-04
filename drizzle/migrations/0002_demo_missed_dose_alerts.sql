create or replace function public.seed_demo_all()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  v_result := public.seed_demo_data();
  insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key, created_at, is_read)
  select x.uid,
         case when x.uid = dl.patient_id then 'Missed dose: ' || m.name else 'Missed dose: ' || p.full_name end,
         case when x.uid = dl.patient_id
              then 'Your ' || to_char(dl.scheduled_for at time zone p.timezone, 'HH12:MI AM') || ' dose was not recorded and has been marked as missed.'
              else p.full_name || ' missed the ' || to_char(dl.scheduled_for at time zone p.timezone, 'HH12:MI AM') || ' dose of ' || m.name || '.' end,
         'missed_dose', dl.patient_id, dl.medication_id,
         'missed:' || dl.medication_id || ':' || extract(epoch from dl.scheduled_for)::bigint || ':' || x.uid,
         dl.scheduled_for + interval '1 hour',
         dl.scheduled_for < now() - interval '1 day'
  from public.dose_logs dl
  join public.medications m on m.id = dl.medication_id
  join public.profiles p on p.id = dl.patient_id and p.is_demo
  cross join lateral (
    select dl.patient_id as uid
    union
    select ca.caregiver_id from public.caregiver_assignments ca where ca.patient_id = dl.patient_id and ca.status = 'active'
  ) x
  where dl.status = 'missed' and dl.scheduled_for > now() - interval '2 days'
  on conflict (dedupe_key) do nothing;
  return v_result;
end $$;
revoke execute on function public.seed_demo_all() from public, anon, authenticated;
grant execute on function public.seed_demo_all() to service_role;
