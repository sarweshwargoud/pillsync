
create type public.app_role as enum ('patient', 'caregiver', 'admin');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ============ PROFILES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text,
  date_of_birth date,
  avatar_url text,
  timezone text not null default 'UTC',
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_created_at_idx on public.profiles (created_at desc);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

-- ============ USER ROLES ============
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);
grant select, insert, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- ============ CAREGIVER ASSIGNMENTS ============
create table public.caregiver_assignments (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid not null references public.profiles(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'removed')),
  can_manage_stock boolean not null default false,
  relationship text,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (caregiver_id, patient_id),
  check (caregiver_id <> patient_id)
);
create index caregiver_assignments_patient_idx on public.caregiver_assignments (patient_id, status);
create index caregiver_assignments_caregiver_status_idx on public.caregiver_assignments (caregiver_id, status);
create index caregiver_assignments_assigned_by_idx on public.caregiver_assignments (assigned_by);
grant select, insert, update, delete on public.caregiver_assignments to authenticated;
grant all on public.caregiver_assignments to service_role;
alter table public.caregiver_assignments enable row level security;

create or replace function public.caregiver_patient_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select patient_id from public.caregiver_assignments
  where caregiver_id = auth.uid() and status = 'active'
$$;
create or replace function public.stock_manager_patient_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select patient_id from public.caregiver_assignments
  where caregiver_id = auth.uid() and status = 'active' and can_manage_stock
$$;
create or replace function public.patient_caregiver_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select caregiver_id from public.caregiver_assignments
  where patient_id = auth.uid() and status = 'active'
$$;
revoke execute on function public.caregiver_patient_ids() from public, anon;
revoke execute on function public.stock_manager_patient_ids() from public, anon;
revoke execute on function public.patient_caregiver_ids() from public, anon;
grant execute on function public.caregiver_patient_ids() to authenticated, service_role;
grant execute on function public.stock_manager_patient_ids() to authenticated, service_role;
grant execute on function public.patient_caregiver_ids() to authenticated, service_role;

-- profiles policies
create policy "Profiles readable by self, admins, linked caregivers and patients"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or (select public.has_role((select auth.uid()), 'admin'))
  or id in (select public.caregiver_patient_ids())
  or id in (select public.patient_caregiver_ids())
);
create policy "Profiles editable by self or admins"
on public.profiles for update to authenticated
using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
with check (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
    if new.is_active is distinct from old.is_active
       or new.is_demo is distinct from old.is_demo
       or new.email is distinct from old.email then
      raise exception 'You are not allowed to change account status fields';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
for each row execute function public.protect_profile_fields();

-- user_roles policies
create policy "Roles readable by self or admins"
on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins assign roles"
on public.user_roles for insert to authenticated
with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins remove roles"
on public.user_roles for delete to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

-- caregiver_assignments policies
create policy "Assignments readable by participants and admins"
on public.caregiver_assignments for select to authenticated
using (
  caregiver_id = (select auth.uid())
  or patient_id = (select auth.uid())
  or (select public.has_role((select auth.uid()), 'admin'))
);
create policy "Admins create assignments"
on public.caregiver_assignments for insert to authenticated
with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins or the patient update assignments"
on public.caregiver_assignments for update to authenticated
using (patient_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')))
with check (patient_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete assignments"
on public.caregiver_assignments for delete to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.validate_caregiver_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
    if new.caregiver_id <> old.caregiver_id or new.patient_id <> old.patient_id or new.assigned_by is distinct from old.assigned_by then
      raise exception 'Only administrators can change who is assigned';
    end if;
  end if;
  if not public.has_role(new.caregiver_id, 'caregiver') then
    raise exception 'The selected user is not a caregiver';
  end if;
  if not public.has_role(new.patient_id, 'patient') then
    raise exception 'The selected user is not a patient';
  end if;
  if tg_op = 'INSERT' then
    new.assigned_by := coalesce(new.assigned_by, auth.uid());
  end if;
  if new.status = 'removed' and (tg_op = 'INSERT' or old.status = 'active') then
    new.removed_at := now();
  elsif new.status = 'active' and tg_op = 'UPDATE' and old.status = 'removed' then
    new.removed_at := null;
    new.assigned_at := now();
  end if;
  return new;
end $$;
create trigger caregiver_assignments_validate before insert or update on public.caregiver_assignments
for each row execute function public.validate_caregiver_assignment();

-- ============ PRESCRIPTIONS ============
create table public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  file_path text,
  file_name text,
  mime_type text,
  extracted_text text,
  extracted_data jsonb,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'processing', 'needs_review', 'verified', 'failed', 'rejected')),
  error_message text,
  uploaded_at timestamptz not null default now(),
  verified_at timestamptz
);
create index prescriptions_patient_idx on public.prescriptions (patient_id, uploaded_at desc);
grant select, insert, update, delete on public.prescriptions to authenticated;
grant all on public.prescriptions to service_role;
alter table public.prescriptions enable row level security;
create policy "Prescriptions readable by owner and caregivers"
on public.prescriptions for select to authenticated
using (patient_id = (select auth.uid()) or patient_id in (select public.caregiver_patient_ids()));
create policy "Owner adds prescriptions" on public.prescriptions for insert to authenticated
with check (patient_id = (select auth.uid()));
create policy "Owner updates prescriptions" on public.prescriptions for update to authenticated
using (patient_id = (select auth.uid())) with check (patient_id = (select auth.uid()));
create policy "Owner deletes prescriptions" on public.prescriptions for delete to authenticated
using (patient_id = (select auth.uid()));

-- ============ MEDICATIONS ============
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  category text not null default 'Others'
    check (category in ('Blood Pressure', 'Diabetes', 'Thyroid', 'Antibiotics', 'Vitamins', 'Heart', 'Others')),
  image_path text,
  dosage text not null default '',
  dose_quantity numeric not null default 1 check (dose_quantity > 0),
  unit text not null default 'tablet',
  quantity_available numeric not null default 0 check (quantity_available >= 0),
  initial_quantity numeric not null default 0 check (initial_quantity >= 0),
  frequency text not null default 'once_daily'
    check (frequency in ('once_daily', 'twice_daily', 'three_times_daily', 'four_times_daily', 'weekly', 'as_needed', 'custom')),
  start_date date not null default current_date,
  end_date date,
  food_instructions text not null default 'any'
    check (food_instructions in ('before_food', 'after_food', 'with_food', 'empty_stomach', 'any')),
  notes text,
  prescription_id uuid references public.prescriptions(id) on delete set null,
  low_stock_days integer not null default 7 check (low_stock_days >= 0),
  refill_lead_days integer not null default 5 check (refill_lead_days >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index medications_patient_idx on public.medications (patient_id, created_at desc);
create index medications_prescription_idx on public.medications (prescription_id);
grant select, insert, update, delete on public.medications to authenticated;
grant all on public.medications to service_role;
alter table public.medications enable row level security;
create trigger medications_updated_at before update on public.medications
for each row execute function public.set_updated_at();
create policy "Medications readable by owner and caregivers"
on public.medications for select to authenticated
using (patient_id = (select auth.uid()) or patient_id in (select public.caregiver_patient_ids()));
create policy "Owner adds medications" on public.medications for insert to authenticated
with check (patient_id = (select auth.uid()));
create policy "Owner updates medications" on public.medications for update to authenticated
using (patient_id = (select auth.uid())) with check (patient_id = (select auth.uid()));
create policy "Owner deletes medications" on public.medications for delete to authenticated
using (patient_id = (select auth.uid()));

-- ============ MEDICATION SCHEDULES ============
create table public.medication_schedules (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  time_of_day time not null,
  days_of_week smallint[] not null default '{0,1,2,3,4,5,6}',
  timezone text not null default 'UTC',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (medication_id, time_of_day)
);
create index medication_schedules_patient_idx on public.medication_schedules (patient_id);
grant select, insert, update, delete on public.medication_schedules to authenticated;
grant all on public.medication_schedules to service_role;
alter table public.medication_schedules enable row level security;
create policy "Schedules readable by owner and caregivers"
on public.medication_schedules for select to authenticated
using (patient_id = (select auth.uid()) or patient_id in (select public.caregiver_patient_ids()));
create policy "Owner adds schedules" on public.medication_schedules for insert to authenticated
with check (patient_id = (select auth.uid()));
create policy "Owner updates schedules" on public.medication_schedules for update to authenticated
using (patient_id = (select auth.uid())) with check (patient_id = (select auth.uid()));
create policy "Owner deletes schedules" on public.medication_schedules for delete to authenticated
using (patient_id = (select auth.uid()));

create or replace function public.validate_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_patient uuid;
begin
  select patient_id into v_patient from public.medications where id = new.medication_id;
  if v_patient is null then raise exception 'Medicine not found'; end if;
  new.patient_id := v_patient;
  if cardinality(new.days_of_week) = 0 then raise exception 'Pick at least one day'; end if;
  return new;
end $$;
create trigger medication_schedules_validate before insert or update on public.medication_schedules
for each row execute function public.validate_schedule();

-- ============ DOSE LOGS ============
create table public.dose_logs (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications(id) on delete cascade,
  schedule_id uuid references public.medication_schedules(id) on delete set null,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  scheduled_for timestamptz not null,
  status text not null check (status in ('taken', 'missed', 'snoozed')),
  actual_time timestamptz,
  snoozed_until timestamptz,
  quantity_consumed numeric not null default 0,
  source text not null default 'patient' check (source in ('patient', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (medication_id, scheduled_for)
);
create index dose_logs_patient_time_idx on public.dose_logs (patient_id, scheduled_for desc);
create index dose_logs_schedule_idx on public.dose_logs (schedule_id);
create index dose_logs_status_idx on public.dose_logs (status, scheduled_for);
grant select, insert, update on public.dose_logs to authenticated;
grant all on public.dose_logs to service_role;
alter table public.dose_logs enable row level security;
create policy "Dose logs readable by owner and caregivers"
on public.dose_logs for select to authenticated
using (patient_id = (select auth.uid()) or patient_id in (select public.caregiver_patient_ids()));
create policy "Owner records doses" on public.dose_logs for insert to authenticated
with check (patient_id = (select auth.uid()));
create policy "Owner updates doses" on public.dose_logs for update to authenticated
using (patient_id = (select auth.uid())) with check (patient_id = (select auth.uid()));

create or replace function public.apply_dose_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_med record;
begin
  select id, patient_id, dose_quantity into v_med from public.medications where id = new.medication_id;
  if v_med.id is null then raise exception 'Medicine not found'; end if;
  new.patient_id := v_med.patient_id;
  new.updated_at := now();
  if new.status in ('taken', 'missed') and new.scheduled_for > now() + interval '3 hours' then
    raise exception 'This dose is not due yet';
  end if;
  if new.status = 'taken' then
    if tg_op = 'INSERT' or old.status <> 'taken' then
      new.actual_time := coalesce(new.actual_time, now());
      new.quantity_consumed := v_med.dose_quantity;
      new.snoozed_until := null;
      update public.medications
        set quantity_available = greatest(0, quantity_available - v_med.dose_quantity)
        where id = v_med.id;
    end if;
  else
    if tg_op = 'UPDATE' and old.status = 'taken' then
      update public.medications
        set quantity_available = quantity_available + old.quantity_consumed
        where id = v_med.id;
    end if;
    new.quantity_consumed := 0;
    new.actual_time := null;
    if new.status = 'snoozed' and new.snoozed_until is null then
      new.snoozed_until := now() + interval '15 minutes';
    end if;
    if new.status = 'missed' then new.snoozed_until := null; end if;
  end if;
  return new;
end $$;
create trigger dose_logs_apply before insert or update on public.dose_logs
for each row execute function public.apply_dose_log();

-- ============ STOCK ADJUSTMENTS (refill history) ============
create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  change_amount numeric not null check (change_amount <> 0),
  reason text not null check (reason in ('initial', 'refill', 'manual_adjustment')),
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_adjustments_med_idx on public.stock_adjustments (medication_id, created_at desc);
create index stock_adjustments_patient_idx on public.stock_adjustments (patient_id, created_at desc);
create index stock_adjustments_created_by_idx on public.stock_adjustments (created_by);
grant select, insert on public.stock_adjustments to authenticated;
grant all on public.stock_adjustments to service_role;
alter table public.stock_adjustments enable row level security;
create policy "Stock history readable by owner and caregivers"
on public.stock_adjustments for select to authenticated
using (patient_id = (select auth.uid()) or patient_id in (select public.caregiver_patient_ids()));
create policy "Owner or permitted caregiver adjusts stock"
on public.stock_adjustments for insert to authenticated
with check (patient_id = (select auth.uid()) or patient_id in (select public.stock_manager_patient_ids()));

create or replace function public.prepare_stock_adjustment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_patient uuid;
begin
  select patient_id into v_patient from public.medications where id = new.medication_id;
  if v_patient is null then raise exception 'Medicine not found'; end if;
  new.patient_id := v_patient;
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end $$;
create trigger stock_adjustments_prepare before insert on public.stock_adjustments
for each row execute function public.prepare_stock_adjustment();

create or replace function public.apply_stock_adjustment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.medications
    set quantity_available = greatest(0, quantity_available + new.change_amount),
        initial_quantity = case when new.reason in ('initial', 'refill') then greatest(0, quantity_available + new.change_amount) else initial_quantity end
    where id = new.medication_id;
  return new;
end $$;
create trigger stock_adjustments_apply after insert on public.stock_adjustments
for each row execute function public.apply_stock_adjustment();

-- ============ NOTIFICATIONS ============
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null default '',
  notification_type text not null
    check (notification_type in ('reminder', 'missed_dose', 'refill', 'prescription_expiry', 'caregiver', 'system', 'emergency')),
  is_read boolean not null default false,
  related_patient_id uuid references public.profiles(id) on delete cascade,
  related_medication_id uuid references public.medications(id) on delete cascade,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_type_idx on public.notifications (notification_type, created_at desc);
create index notifications_patient_idx on public.notifications (related_patient_id);
create index notifications_med_idx on public.notifications (related_medication_id);
grant select, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Own notifications readable" on public.notifications for select to authenticated
using (user_id = (select auth.uid()));
create policy "Own notifications updatable" on public.notifications for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Own notifications deletable" on public.notifications for delete to authenticated
using (user_id = (select auth.uid()));

-- ============ NOTIFICATION PREFERENCES ============
create table public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  in_app_enabled boolean not null default true,
  push_enabled boolean not null default false,
  email_enabled boolean not null default false,
  sms_enabled boolean not null default false,
  reminder_alerts boolean not null default true,
  missed_dose_alerts boolean not null default true,
  refill_alerts boolean not null default true,
  caregiver_alerts boolean not null default true,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
alter table public.notification_preferences enable row level security;
create trigger notification_preferences_updated_at before update on public.notification_preferences
for each row execute function public.set_updated_at();
create policy "Own preferences readable" on public.notification_preferences for select to authenticated
using (user_id = (select auth.uid()));
create policy "Own preferences insertable" on public.notification_preferences for insert to authenticated
with check (user_id = (select auth.uid()));
create policy "Own preferences updatable" on public.notification_preferences for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============ SYSTEM SETTINGS ============
create table public.system_settings (
  id integer primary key default 1 check (id = 1),
  missed_dose_grace_minutes integer not null default 60 check (missed_dose_grace_minutes between 15 and 720),
  reminder_window_minutes integer not null default 30 check (reminder_window_minutes between 5 and 180),
  low_stock_alerts_enabled boolean not null default true,
  expiry_alerts_enabled boolean not null default true,
  caregiver_missed_alerts_enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index system_settings_updated_by_idx on public.system_settings (updated_by);
grant select, update on public.system_settings to authenticated;
grant all on public.system_settings to service_role;
alter table public.system_settings enable row level security;
create trigger system_settings_updated_at before update on public.system_settings
for each row execute function public.set_updated_at();
create policy "Admins read settings" on public.system_settings for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update settings" on public.system_settings for update to authenticated
using ((select public.has_role((select auth.uid()), 'admin')))
with check ((select public.has_role((select auth.uid()), 'admin')));
insert into public.system_settings (id) values (1);

-- ============ NOTIFICATION DELIVERIES ============
create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'push', 'email', 'sms')),
  status text not null check (status in ('delivered', 'not_configured', 'failed', 'suppressed')),
  detail text,
  created_at timestamptz not null default now()
);
create index notification_deliveries_created_idx on public.notification_deliveries (created_at desc);
create index notification_deliveries_notification_idx on public.notification_deliveries (notification_id);
create index notification_deliveries_user_idx on public.notification_deliveries (user_id);
grant select on public.notification_deliveries to authenticated;
grant all on public.notification_deliveries to service_role;
alter table public.notification_deliveries enable row level security;
create policy "Admins read delivery logs" on public.notification_deliveries for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.log_notification_delivery()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_pref record;
begin
  select * into v_pref from public.notification_preferences where user_id = new.user_id;
  insert into public.notification_deliveries (notification_id, user_id, channel, status, detail)
  values (new.id, new.user_id, 'in_app',
    case when coalesce(v_pref.in_app_enabled, true) then 'delivered' else 'suppressed' end,
    case when coalesce(v_pref.in_app_enabled, true) then null else 'In-app alerts turned off by user' end);
  if coalesce(v_pref.push_enabled, false) then
    insert into public.notification_deliveries (notification_id, user_id, channel, status, detail)
    values (new.id, new.user_id, 'push', 'not_configured', 'Push provider not connected');
  end if;
  if coalesce(v_pref.email_enabled, false) then
    insert into public.notification_deliveries (notification_id, user_id, channel, status, detail)
    values (new.id, new.user_id, 'email', 'not_configured', 'Email provider not connected');
  end if;
  if coalesce(v_pref.sms_enabled, false) then
    insert into public.notification_deliveries (notification_id, user_id, channel, status, detail)
    values (new.id, new.user_id, 'sms', 'not_configured', 'SMS provider not connected');
  end if;
  return new;
end $$;
create trigger notifications_log_delivery after insert on public.notifications
for each row execute function public.log_notification_delivery();

-- ============ AUDIT LOGS ============
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_action_idx on public.audit_logs (action, created_at desc);
grant select, insert on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "Admins read audit logs" on public.audit_logs for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Users log their own sign-in events" on public.audit_logs for insert to authenticated
with check (actor_id = (select auth.uid()) and action in ('login', 'logout') and target_id = (select auth.uid()));

create or replace function public.audit_user_roles()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'role_assigned', 'user', new.user_id, jsonb_build_object('role', new.role));
    return new;
  else
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'role_removed', 'user', old.user_id, jsonb_build_object('role', old.role));
    return old;
  end if;
end $$;
create trigger user_roles_audit after insert or delete on public.user_roles
for each row execute function public.audit_user_roles();

create or replace function public.audit_profile_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_active is distinct from old.is_active then
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), case when new.is_active then 'account_activated' else 'account_deactivated' end,
      'user', new.id, jsonb_build_object('email', new.email));
  end if;
  return new;
end $$;
create trigger profiles_audit_status after update on public.profiles
for each row execute function public.audit_profile_status();

create or replace function public.audit_caregiver_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cg text; v_pt text;
begin
  select full_name into v_cg from public.profiles where id = new.caregiver_id;
  select full_name into v_pt from public.profiles where id = new.patient_id;
  if tg_op = 'INSERT' or (old.status = 'removed' and new.status = 'active') then
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'caregiver_assigned', 'assignment', new.id,
      jsonb_build_object('caregiver', v_cg, 'patient', v_pt));
    if new.status = 'active' then
      insert into public.notifications (user_id, title, message, notification_type, related_patient_id)
      values (new.caregiver_id, 'New patient assigned', v_pt || ' has been assigned to your care.', 'caregiver', new.patient_id),
             (new.patient_id, 'Caregiver connected', v_cg || ' can now follow your medication progress.', 'caregiver', new.patient_id);
    end if;
  elsif old.status = 'active' and new.status = 'removed' then
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'caregiver_unassigned', 'assignment', new.id,
      jsonb_build_object('caregiver', v_cg, 'patient', v_pt));
  elsif old.can_manage_stock is distinct from new.can_manage_stock then
    insert into public.audit_logs (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'stock_permission_changed', 'assignment', new.id,
      jsonb_build_object('caregiver', v_cg, 'patient', v_pt, 'can_manage_stock', new.can_manage_stock));
  end if;
  return new;
end $$;
create trigger caregiver_assignments_audit after insert or update on public.caregiver_assignments
for each row execute function public.audit_caregiver_assignment();

-- ============ SIGN-UP ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_role text := coalesce(new.raw_user_meta_data ->> 'requested_role', 'patient');
begin
  if v_role not in ('patient', 'caregiver') then v_role := 'patient'; end if;
  insert into public.profiles (id, full_name, email, is_demo, timezone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    coalesce(new.email, '') like '%@pillsync.demo',
    coalesce(nullif(new.raw_user_meta_data ->> 'timezone', ''), 'UTC')
  );
  insert into public.user_roles (user_id, role) values (new.id, v_role::public.app_role);
  insert into public.notification_preferences (user_id) values (new.id);
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values (new.id, 'user_created', 'user', new.id, jsonb_build_object('role', v_role, 'email', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ============ REMINDER ENGINE ============
create or replace function public.process_medication_reminders()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_settings record;
  v_grace interval;
  v_window interval;
  r record;
  v_count integer;
  n_rem integer := 0; n_missed integer := 0; n_low integer := 0; n_exp integer := 0;
  v_when text;
begin
  select * into v_settings from public.system_settings where id = 1;
  v_grace := make_interval(mins => coalesce(v_settings.missed_dose_grace_minutes, 60));
  v_window := make_interval(mins => coalesce(v_settings.reminder_window_minutes, 30));

  for r in
    with due as (
      select s.id as schedule_id, s.medication_id, m.patient_id, m.name, m.dosage, s.timezone,
             ((d.local_date + s.time_of_day) at time zone s.timezone) as due_at
      from public.medication_schedules s
      join public.medications m on m.id = s.medication_id and m.is_active
      join public.profiles p on p.id = m.patient_id and p.is_active
      cross join lateral (
        select ((now() at time zone s.timezone)::date + g.off) as local_date
        from generate_series(-1, 0) as g(off)
      ) d
      where s.is_active
        and extract(dow from d.local_date)::int = any (s.days_of_week)
        and d.local_date >= m.start_date
        and (m.end_date is null or d.local_date <= m.end_date)
    )
    select due.*, dl.id as log_id, dl.status as log_status, dl.snoozed_until
    from due
    left join public.dose_logs dl on dl.medication_id = due.medication_id and dl.scheduled_for = due.due_at
    where due.due_at <= now() and due.due_at > now() - interval '36 hours'
  loop
    v_when := to_char(r.due_at at time zone r.timezone, 'HH12:MI AM');
    if r.log_id is null and r.due_at > now() - v_window then
      insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
      select r.patient_id, 'Time to take ' || r.name,
             'Your ' || v_when || ' dose (' || coalesce(nullif(r.dosage, ''), 'scheduled dose') || ') is due now.',
             'reminder', r.patient_id, r.medication_id,
             'reminder:' || r.medication_id || ':' || extract(epoch from r.due_at)::bigint
      from public.notification_preferences np
      where np.user_id = r.patient_id and np.reminder_alerts
      on conflict (dedupe_key) do nothing;
      get diagnostics v_count = row_count;
      n_rem := n_rem + v_count;
    elsif r.log_status = 'snoozed' and r.snoozed_until <= now() and r.snoozed_until > now() - v_window then
      insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
      values (r.patient_id, 'Snoozed reminder: ' || r.name,
              'You snoozed your ' || v_when || ' dose. It''s time to take it now.',
              'reminder', r.patient_id, r.medication_id,
              'snooze:' || r.log_id || ':' || extract(epoch from r.snoozed_until)::bigint)
      on conflict (dedupe_key) do nothing;
      get diagnostics v_count = row_count;
      n_rem := n_rem + v_count;
    end if;

    if (r.log_id is null and r.due_at < now() - v_grace)
       or (r.log_status = 'snoozed' and coalesce(r.snoozed_until, r.due_at) < now() - v_grace) then
      insert into public.dose_logs (medication_id, schedule_id, patient_id, scheduled_for, status, source)
      values (r.medication_id, r.schedule_id, r.patient_id, r.due_at, 'missed', 'system')
      on conflict (medication_id, scheduled_for) do update
        set status = 'missed', source = 'system'
        where public.dose_logs.status = 'snoozed';
      get diagnostics v_count = row_count;
      if v_count > 0 then
        n_missed := n_missed + 1;
        insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
        select r.patient_id, 'Missed dose: ' || r.name,
               'Your ' || v_when || ' dose was not recorded and has been marked as missed.',
               'missed_dose', r.patient_id, r.medication_id,
               'missed:' || r.medication_id || ':' || extract(epoch from r.due_at)::bigint || ':' || r.patient_id
        from public.notification_preferences np
        where np.user_id = r.patient_id and np.missed_dose_alerts
        on conflict (dedupe_key) do nothing;
        if coalesce(v_settings.caregiver_missed_alerts_enabled, true) then
          insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
          select ca.caregiver_id, 'Missed dose: ' || p.full_name,
                 p.full_name || ' missed the ' || v_when || ' dose of ' || r.name || '.',
                 'missed_dose', r.patient_id, r.medication_id,
                 'missed:' || r.medication_id || ':' || extract(epoch from r.due_at)::bigint || ':' || ca.caregiver_id
          from public.caregiver_assignments ca
          join public.profiles p on p.id = r.patient_id
          where ca.patient_id = r.patient_id and ca.status = 'active'
          on conflict (dedupe_key) do nothing;
        end if;
      end if;
    end if;
  end loop;

  if coalesce(v_settings.low_stock_alerts_enabled, true) then
    for r in
      select m.id, m.patient_id, m.name, m.quantity_available, m.low_stock_days, m.unit, p.full_name,
             m.dose_quantity * coalesce((
               select sum(cardinality(s.days_of_week))::numeric / 7
               from public.medication_schedules s where s.medication_id = m.id and s.is_active
             ), 0) as daily_use
      from public.medications m
      join public.profiles p on p.id = m.patient_id and p.is_active
      where m.is_active
    loop
      if r.daily_use > 0 and r.quantity_available / r.daily_use <= r.low_stock_days then
        insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
        select x.uid,
               case when x.uid = r.patient_id then 'Refill soon: ' || r.name else 'Low stock: ' || r.full_name end,
               r.name || ' has ' || trim(to_char(r.quantity_available, 'FM999990.##')) || ' ' || r.unit || '(s) left — about '
                 || floor(r.quantity_available / r.daily_use)::int || ' day(s) of supply.',
               'refill', r.patient_id, r.id,
               'lowstock:' || r.id || ':' || current_date || ':' || x.uid
        from (
          select r.patient_id as uid
          where exists (select 1 from public.notification_preferences np where np.user_id = r.patient_id and np.refill_alerts)
          union
          select ca.caregiver_id from public.caregiver_assignments ca where ca.patient_id = r.patient_id and ca.status = 'active'
        ) x
        on conflict (dedupe_key) do nothing;
        get diagnostics v_count = row_count;
        n_low := n_low + v_count;
      end if;
    end loop;
  end if;

  if coalesce(v_settings.expiry_alerts_enabled, true) then
    insert into public.notifications (user_id, title, message, notification_type, related_patient_id, related_medication_id, dedupe_key)
    select m.patient_id, 'Prescription ending: ' || m.name,
           'Your course of ' || m.name || ' ends on ' || to_char(m.end_date, 'Mon DD') || '. Check with your doctor about renewing it.',
           'prescription_expiry', m.patient_id, m.id,
           'expiry:' || m.id || ':' || m.end_date
    from public.medications m
    join public.profiles p on p.id = m.patient_id and p.is_active
    where m.is_active and m.end_date between current_date and current_date + 3
    on conflict (dedupe_key) do nothing;
    get diagnostics v_count = row_count;
    n_exp := v_count;
  end if;

  return jsonb_build_object('reminders', n_rem, 'missed', n_missed, 'low_stock', n_low, 'expiry', n_exp, 'ran_at', now());
end $$;
revoke execute on function public.process_medication_reminders() from public, anon, authenticated;
grant execute on function public.process_medication_reminders() to service_role;

-- ============ ADMIN STATS ============
create or replace function public.admin_platform_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Forbidden';
  end if;
  return jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'active_users', (select count(*) from public.profiles where is_active),
    'total_patients', (select count(distinct user_id) from public.user_roles where role = 'patient'),
    'total_caregivers', (select count(distinct user_id) from public.user_roles where role = 'caregiver'),
    'total_admins', (select count(distinct user_id) from public.user_roles where role = 'admin'),
    'total_medications', (select count(*) from public.medications),
    'active_medications', (select count(*) from public.medications where is_active),
    'active_schedules', (select count(*) from public.medication_schedules s join public.medications m on m.id = s.medication_id where s.is_active and m.is_active),
    'total_reminders', (select count(*) from public.notifications where notification_type = 'reminder'),
    'missed_events', (select count(*) from public.dose_logs where status = 'missed'),
    'taken_events', (select count(*) from public.dose_logs where status = 'taken'),
    'prescriptions_uploaded', (select count(*) from public.prescriptions),
    'refill_alerts', (select count(*) from public.notifications where notification_type = 'refill'),
    'active_assignments', (select count(*) from public.caregiver_assignments where status = 'active'),
    'events_24h', (select count(*) from public.audit_logs where created_at > now() - interval '24 hours'),
    'logins_7d', (select count(*) from public.audit_logs where action = 'login' and created_at > now() - interval '7 days'),
    'refills_30d', (select count(*) from public.stock_adjustments where reason = 'refill' and created_at > now() - interval '30 days'),
    'adherence_trend', (
      select coalesce(jsonb_agg(jsonb_build_object('day', t.day, 'taken', t.taken, 'missed', t.missed) order by t.day), '[]'::jsonb)
      from (
        select g.day::date as day,
               count(dl.id) filter (where dl.status = 'taken') as taken,
               count(dl.id) filter (where dl.status = 'missed') as missed
        from generate_series(current_date - 13, current_date, interval '1 day') as g(day)
        left join public.dose_logs dl on dl.scheduled_for >= g.day and dl.scheduled_for < g.day + interval '1 day'
        group by g.day
      ) t
    ),
    'registrations', (
      select coalesce(jsonb_agg(jsonb_build_object('day', t.day, 'count', t.cnt) order by t.day), '[]'::jsonb)
      from (
        select g.day::date as day, count(p.id) as cnt
        from generate_series(current_date - 29, current_date, interval '1 day') as g(day)
        left join public.profiles p on p.created_at >= g.day and p.created_at < g.day + interval '1 day'
        group by g.day
      ) t
    ),
    'notifications_by_type', (
      select coalesce(jsonb_object_agg(notification_type, cnt), '{}'::jsonb)
      from (select notification_type, count(*) as cnt from public.notifications group by notification_type) t
    ),
    'deliveries_by_status', (
      select coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'status', status, 'count', cnt)), '[]'::jsonb)
      from (select channel, status, count(*) as cnt from public.notification_deliveries group by channel, status) t
    )
  );
end $$;
revoke execute on function public.admin_platform_stats() from public, anon;
grant execute on function public.admin_platform_stats() to authenticated, service_role;

-- ============ DEMO DATA ============
create or replace function public.seed_demo_patient(_patient uuid, _tz text, _meds jsonb, _miss_every integer)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_med jsonb;
  v_med_id uuid;
  v_idx integer := 0;
  v_time text;
  v_tidx integer;
  v_sched_id uuid;
  v_day integer;
  v_local date;
  v_due timestamptz;
  v_status text;
begin
  for v_med in select * from jsonb_array_elements(_meds) loop
    v_idx := v_idx + 1;
    insert into public.medications (patient_id, name, category, dosage, dose_quantity, unit, quantity_available, initial_quantity,
      frequency, start_date, end_date, food_instructions, notes, low_stock_days, refill_lead_days)
    values (_patient, v_med ->> 'name', v_med ->> 'category', v_med ->> 'dosage',
      coalesce((v_med ->> 'dose_quantity')::numeric, 1), coalesce(v_med ->> 'unit', 'tablet'),
      1000, (v_med ->> 'initial')::numeric, v_med ->> 'frequency',
      current_date - 30,
      case when v_med ? 'end_in_days' then current_date + (v_med ->> 'end_in_days')::int else null end,
      v_med ->> 'food', v_med ->> 'notes', 7, 5)
    returning id into v_med_id;

    v_tidx := 0;
    for v_time in select * from jsonb_array_elements_text(v_med -> 'times') loop
      v_tidx := v_tidx + 1;
      insert into public.medication_schedules (medication_id, patient_id, time_of_day, timezone)
      values (v_med_id, _patient, v_time::time, _tz)
      returning id into v_sched_id;

      for v_day in 0..14 loop
        v_local := (now() at time zone _tz)::date - v_day;
        v_due := (v_local + v_time::time) at time zone _tz;
        continue when v_due > now() - interval '75 minutes';
        if ((v_day * 3 + v_idx * 5 + v_tidx * 7) % _miss_every) = 0 then
          v_status := 'missed';
        else
          v_status := 'taken';
        end if;
        insert into public.dose_logs (medication_id, schedule_id, patient_id, scheduled_for, status, actual_time, source)
        values (v_med_id, v_sched_id, _patient, v_due, v_status,
          case when v_status = 'taken' then v_due + make_interval(mins => ((v_day + v_idx * 4) % 35)) else null end,
          case when v_status = 'missed' then 'system' else 'patient' end)
        on conflict (medication_id, scheduled_for) do nothing;
      end loop;
    end loop;

    insert into public.stock_adjustments (medication_id, patient_id, change_amount, reason, note, created_at)
    values (v_med_id, _patient, (v_med ->> 'initial')::numeric, 'initial', 'Starting stock (demo data)', now() - interval '30 days');
    if (v_med ->> 'refilled')::boolean is true then
      insert into public.stock_adjustments (medication_id, patient_id, change_amount, reason, note, created_at)
      values (v_med_id, _patient, 30, 'refill', 'Pharmacy refill (demo data)', now() - interval '9 days');
    end if;

    update public.medications
      set quantity_available = (v_med ->> 'stock')::numeric,
          initial_quantity = (v_med ->> 'initial')::numeric
      where id = v_med_id;
  end loop;
end $$;
revoke execute on function public.seed_demo_patient(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.seed_demo_patient(uuid, text, jsonb, integer) to service_role;

create or replace function public.seed_demo_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_alex uuid; v_jordan uuid; v_admin uuid; v_maria uuid; v_robert uuid; v_priya uuid; v_sam uuid;
  v_patients uuid[];
  v_all uuid[];
  v_tz text := 'Asia/Kolkata';
begin
  select id into v_alex from public.profiles where email = 'patient@pillsync.demo';
  select id into v_jordan from public.profiles where email = 'caregiver@pillsync.demo';
  select id into v_admin from public.profiles where email = 'admin@pillsync.demo';
  select id into v_maria from public.profiles where email = 'maria.chen@pillsync.demo';
  select id into v_robert from public.profiles where email = 'robert.james@pillsync.demo';
  select id into v_priya from public.profiles where email = 'priya.patel@pillsync.demo';
  select id into v_sam from public.profiles where email = 'sam.lee@pillsync.demo';
  if v_alex is null or v_jordan is null or v_admin is null or v_maria is null or v_robert is null or v_priya is null or v_sam is null then
    raise exception 'Demo accounts are missing';
  end if;
  v_patients := array[v_alex, v_maria, v_robert, v_priya];
  v_all := v_patients || array[v_jordan, v_admin, v_sam];

  select coalesce(timezone, v_tz) into v_tz from public.profiles where id = v_alex;

  update public.profiles set full_name = 'Alex Morgan', date_of_birth = '1979-04-12', phone = '+1 (555) 014-2290', is_demo = true, is_active = true where id = v_alex;
  update public.profiles set full_name = 'Jordan Smith', date_of_birth = '1986-09-03', phone = '+1 (555) 017-8812', is_demo = true, is_active = true where id = v_jordan;
  update public.profiles set full_name = 'System Administrator', is_demo = true, is_active = true where id = v_admin;
  update public.profiles set full_name = 'Maria Chen', date_of_birth = '1952-02-21', phone = '+1 (555) 013-4471', is_demo = true, is_active = true, timezone = v_tz where id = v_maria;
  update public.profiles set full_name = 'Robert James', date_of_birth = '1946-11-30', phone = '+1 (555) 019-2034', is_demo = true, is_active = true, timezone = v_tz where id = v_robert;
  update public.profiles set full_name = 'Priya Patel', date_of_birth = '1990-06-15', phone = '+1 (555) 012-5560', is_demo = true, is_active = true, timezone = v_tz where id = v_priya;
  update public.profiles set full_name = 'Sam Lee', date_of_birth = '1983-01-08', phone = '+1 (555) 016-3390', is_demo = true, is_active = true where id = v_sam;

  delete from public.user_roles where user_id = v_admin and role <> 'admin';
  insert into public.user_roles (user_id, role) values (v_admin, 'admin') on conflict do nothing;
  delete from public.user_roles where user_id in (v_jordan, v_sam) and role <> 'caregiver';
  insert into public.user_roles (user_id, role) values (v_jordan, 'caregiver'), (v_sam, 'caregiver') on conflict do nothing;
  delete from public.user_roles where user_id = any (v_patients) and role <> 'patient';
  insert into public.user_roles (user_id, role) select unnest(v_patients), 'patient' on conflict do nothing;

  delete from public.caregiver_assignments where caregiver_id = any (v_all) or patient_id = any (v_all);
  delete from public.medications where patient_id = any (v_patients);
  delete from public.prescriptions where patient_id = any (v_patients);
  delete from public.notifications where user_id = any (v_all);

  perform public.seed_demo_patient(v_alex, v_tz, '[
    {"name":"Amlodipine","category":"Blood Pressure","dosage":"5 mg","dose_quantity":1,"unit":"tablet","initial":60,"stock":34,"frequency":"once_daily","food":"after_food","times":["08:00"],"notes":"Keeps blood pressure steady. Take at the same time each morning."},
    {"name":"Metformin","category":"Diabetes","dosage":"500 mg","dose_quantity":1,"unit":"tablet","initial":60,"stock":9,"frequency":"twice_daily","food":"with_food","times":["08:30","20:00"],"notes":"Take with breakfast and dinner."},
    {"name":"Levothyroxine","category":"Thyroid","dosage":"50 mcg","dose_quantity":1,"unit":"tablet","initial":90,"stock":52,"frequency":"once_daily","food":"empty_stomach","times":["06:30"],"notes":"Take 30 minutes before breakfast with water."},
    {"name":"Vitamin D3","category":"Vitamins","dosage":"1000 IU","dose_quantity":1,"unit":"capsule","initial":90,"stock":71,"frequency":"once_daily","food":"with_food","times":["13:00"],"notes":"Daily supplement."},
    {"name":"Atorvastatin","category":"Heart","dosage":"20 mg","dose_quantity":1,"unit":"tablet","initial":30,"stock":4,"frequency":"once_daily","food":"any","times":["21:30"],"notes":"Cholesterol medicine, taken at night.","refilled":true}
  ]'::jsonb, 9);

  perform public.seed_demo_patient(v_maria, v_tz, '[
    {"name":"Lisinopril","category":"Blood Pressure","dosage":"10 mg","dose_quantity":1,"unit":"tablet","initial":60,"stock":41,"frequency":"once_daily","food":"any","times":["09:00"]},
    {"name":"Calcium + D","category":"Vitamins","dosage":"600 mg","dose_quantity":1,"unit":"tablet","initial":60,"stock":38,"frequency":"once_daily","food":"with_food","times":["13:30"]},
    {"name":"Aspirin","category":"Heart","dosage":"75 mg","dose_quantity":1,"unit":"tablet","initial":30,"stock":22,"frequency":"once_daily","food":"after_food","times":["20:30"]}
  ]'::jsonb, 23);

  perform public.seed_demo_patient(v_robert, v_tz, '[
    {"name":"Glimepiride","category":"Diabetes","dosage":"2 mg","dose_quantity":1,"unit":"tablet","initial":30,"stock":5,"frequency":"once_daily","food":"before_food","times":["07:30"]},
    {"name":"Losartan","category":"Blood Pressure","dosage":"50 mg","dose_quantity":1,"unit":"tablet","initial":60,"stock":27,"frequency":"once_daily","food":"any","times":["09:30"]},
    {"name":"Amoxicillin","category":"Antibiotics","dosage":"500 mg","dose_quantity":1,"unit":"capsule","initial":21,"stock":6,"frequency":"three_times_daily","food":"after_food","times":["08:00","14:00","21:00"],"end_in_days":2},
    {"name":"Clopidogrel","category":"Heart","dosage":"75 mg","dose_quantity":1,"unit":"tablet","initial":30,"stock":18,"frequency":"once_daily","food":"with_food","times":["19:30"]}
  ]'::jsonb, 3);

  perform public.seed_demo_patient(v_priya, v_tz, '[
    {"name":"Levothyroxine","category":"Thyroid","dosage":"25 mcg","dose_quantity":1,"unit":"tablet","initial":90,"stock":63,"frequency":"once_daily","food":"empty_stomach","times":["07:00"]},
    {"name":"Iron + Folic Acid","category":"Vitamins","dosage":"1 tablet","dose_quantity":1,"unit":"tablet","initial":30,"stock":12,"frequency":"once_daily","food":"after_food","times":["14:00"]}
  ]'::jsonb, 6);

  insert into public.caregiver_assignments (caregiver_id, patient_id, status, can_manage_stock, relationship, assigned_by, assigned_at) values
    (v_jordan, v_alex, 'active', true, 'Family member', v_admin, now() - interval '28 days'),
    (v_jordan, v_maria, 'active', false, 'Home care nurse', v_admin, now() - interval '21 days'),
    (v_jordan, v_robert, 'active', false, 'Home care nurse', v_admin, now() - interval '14 days'),
    (v_sam, v_priya, 'active', true, 'Spouse', v_admin, now() - interval '10 days');

  insert into public.prescriptions (patient_id, file_name, mime_type, verification_status, extracted_text, uploaded_at, verified_at) values
    (v_alex, 'cardiology-prescription.pdf', 'application/pdf', 'verified', 'Demo record — Atorvastatin 20 mg, once daily at night, 30 days.', now() - interval '12 days', now() - interval '12 days');

  insert into public.notifications (user_id, title, message, notification_type, related_patient_id, created_at, is_read) values
    (v_alex, 'Welcome to PillSync', 'This is a demonstration account filled with sample data.', 'system', v_alex, now() - interval '20 days', true),
    (v_admin, 'Demo environment ready', 'Sample users, caregivers and medication records were created.', 'system', null, now() - interval '1 hour', false);

  insert into public.audit_logs (actor_id, action, target_type, target_id, details, created_at) values
    (v_admin, 'login', 'user', v_admin, '{"note":"demo data"}', now() - interval '2 days'),
    (v_admin, 'settings_updated', 'system', null, '{"missed_dose_grace_minutes":60,"note":"demo data"}', now() - interval '2 days'),
    (v_jordan, 'login', 'user', v_jordan, '{"note":"demo data"}', now() - interval '1 day'),
    (v_alex, 'login', 'user', v_alex, '{"note":"demo data"}', now() - interval '5 hours');

  perform public.process_medication_reminders();

  return jsonb_build_object('ok', true, 'seeded_at', now());
end $$;
revoke execute on function public.seed_demo_data() from public, anon, authenticated;
grant execute on function public.seed_demo_data() to service_role;

-- ============ STORAGE POLICIES (patient-files bucket) ============
create policy "Patient files readable by owner and caregivers"
on storage.objects for select to authenticated
using (
  bucket_id = 'patient-files'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (storage.foldername(name))[1] in (select pid::text from public.caregiver_patient_ids() as pid)
  )
);
create policy "Patients upload own files"
on storage.objects for insert to authenticated
with check (bucket_id = 'patient-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Patients update own files"
on storage.objects for update to authenticated
using (bucket_id = 'patient-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'patient-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Patients delete own files"
on storage.objects for delete to authenticated
using (bucket_id = 'patient-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
