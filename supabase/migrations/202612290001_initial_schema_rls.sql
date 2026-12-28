-- Jigyasa initial schema, strict Row-Level Security (RLS), Leaderboard RPC & #12 Atomic Budget RPCs.
-- Version: 202612290001
-- Safe to apply via `npx supabase db push` or Supabase SQL Editor on project jcqzukhfufsotpxphftj.
-- Rollback script: supabase/rollbacks/202612290001_rollback.sql

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Learner Profiles (1:1 with auth.users)
-- ============================================================================
create table if not exists public.learner_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  avatar_url text check (avatar_url is null or (avatar_url like 'https://%' and char_length(avatar_url) <= 500)),
  preferred_locale text not null default 'en' check (preferred_locale in ('en', 'hi')),
  show_on_leaderboard boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_leaderboard
  on public.learner_profiles(id)
  where show_on_leaderboard = true;

alter table public.learner_profiles enable row level security;
alter table public.learner_profiles force row level security;

drop policy if exists "learner_profiles_select_own" on public.learner_profiles;
create policy "learner_profiles_select_own"
  on public.learner_profiles for select
  using (auth.uid() = id);

drop policy if exists "learner_profiles_insert_own" on public.learner_profiles;
create policy "learner_profiles_insert_own"
  on public.learner_profiles for insert
  with check (auth.uid() = id);

drop policy if exists "learner_profiles_update_own" on public.learner_profiles;
create policy "learner_profiles_update_own"
  on public.learner_profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ============================================================================
-- 2. Courses (Private user-generated, Community-published, and Curated default courses)
--    Normalized separately from `course_enrollments` so publishing a course NEVER
--    exposes the author's quiz answers, progress, or private experience text.
-- ============================================================================
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  owner_id uuid references auth.users(id) on delete set null,
  visibility text not null default 'private' check (visibility in ('private', 'public', 'curated')),
  topic text not null default 'General' check (char_length(topic) <= 120),
  title text not null check (char_length(trim(title)) between 1 and 200),
  goal text not null check (char_length(goal) <= 600),
  locale text not null default 'en' check (locale in ('en', 'hi')),
  course_language text not null default 'en' check (course_language in ('en', 'hi', 'hinglish')),
  estimated_minutes integer not null default 12 check (estimated_minutes between 1 and 180),
  outline_json jsonb not null,
  sections_json jsonb not null default '{}'::jsonb,
  reviewed boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_courses_owner on public.courses(owner_id, updated_at desc);
create index if not exists idx_courses_visibility on public.courses(visibility, published_at desc)
  where visibility in ('public', 'curated');
create index if not exists idx_courses_public_owner on public.courses(owner_id)
  where visibility = 'public' and owner_id is not null;

alter table public.courses enable row level security;
alter table public.courses force row level security;

drop policy if exists "courses_select_public_or_own" on public.courses;
create policy "courses_select_public_or_own"
  on public.courses for select
  using (visibility in ('public', 'curated') or auth.uid() = owner_id);

drop policy if exists "courses_insert_own" on public.courses;
create policy "courses_insert_own"
  on public.courses for insert
  with check (auth.uid() = owner_id and visibility in ('private', 'public') and reviewed = false);

drop policy if exists "courses_update_own" on public.courses;
create policy "courses_update_own"
  on public.courses for update
  using (auth.uid() = owner_id and visibility in ('private', 'public'))
  with check (auth.uid() = owner_id and visibility in ('private', 'public') and reviewed = false);

drop policy if exists "courses_delete_own" on public.courses;
create policy "courses_delete_own"
  on public.courses for delete
  using (auth.uid() = owner_id and visibility in ('private', 'public'));

-- ============================================================================
-- 3. Course Enrollments & Per-Learner Progress (Strictly private to owner_id)
-- ============================================================================
create table if not exists public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  sections_completed integer not null default 0 check (sections_completed >= 0),
  sections_total integer not null default 0 check (sections_total >= 0),
  progress_json jsonb not null default '{}'::jsonb,
  last_opened_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, course_id)
);

create index if not exists idx_enrollments_owner_recent
  on public.course_enrollments(owner_id, last_opened_at desc);
create index if not exists idx_enrollments_course_id
  on public.course_enrollments(course_id);

alter table public.course_enrollments enable row level security;
alter table public.course_enrollments force row level security;

drop policy if exists "enrollments_all_own" on public.course_enrollments;
create policy "enrollments_all_own"
  on public.course_enrollments for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- ============================================================================
-- 4. Guided Lesson Checkpoints (Optimistic version concurrency + owner RLS)
-- ============================================================================
create table if not exists public.lesson_checkpoints (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  lesson_id text not null check (char_length(lesson_id) between 1 and 64),
  course_id text not null check (char_length(course_id) between 1 and 64),
  course_revision integer not null default 1 check (course_revision > 0),
  lesson_revision integer not null default 1 check (lesson_revision > 0),
  version integer not null default 1 check (version >= 0),
  active_step_id text not null,
  completed_steps integer not null default 0 check (completed_steps >= 0),
  total_steps integer not null default 3 check (total_steps > 0),
  is_completed boolean not null default false,
  checkpoint_json jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, lesson_id)
);

create index if not exists idx_checkpoints_owner_recent
  on public.lesson_checkpoints(owner_id, updated_at desc);
create index if not exists idx_checkpoints_completed_owner
  on public.lesson_checkpoints(owner_id)
  where is_completed = true;

alter table public.lesson_checkpoints enable row level security;
alter table public.lesson_checkpoints force row level security;

drop policy if exists "checkpoints_all_own" on public.lesson_checkpoints;
create policy "checkpoints_all_own"
  on public.lesson_checkpoints for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- ============================================================================
-- 5. AI Mentor & Tutor Threads (Lesson Mentor, Sandbox Flow Mentor, Section Tutor)
-- ============================================================================
create table if not exists public.mentor_threads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  surface text not null check (surface in ('lesson', 'sandbox', 'section')),
  ref_id text not null check (char_length(ref_id) between 1 and 128),
  title text not null default '' check (char_length(title) <= 200),
  message_count integer not null default 0 check (message_count >= 0),
  messages_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, surface, ref_id)
);

create index if not exists idx_mentor_threads_owner_recent
  on public.mentor_threads(owner_id, updated_at desc);

alter table public.mentor_threads enable row level security;
alter table public.mentor_threads force row level security;

drop policy if exists "mentor_threads_all_own" on public.mentor_threads;
create policy "mentor_threads_all_own"
  on public.mentor_threads for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- ============================================================================
-- 6. Activity Events (Structured non-PII telemetry for profile stats & analytics)
-- ============================================================================
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'course_created',
      'course_published',
      'course_started',
      'section_completed',
      'course_completed',
      'lesson_checkpoint_saved',
      'lesson_completed',
      'mentor_turn',
      'sandbox_flow_turn',
      'section_tutor_turn'
    )
  ),
  surface text not null check (surface in ('lesson', 'planner', 'sandbox', 'profile')),
  ref_id text check (ref_id is null or char_length(ref_id) <= 128),
  meta_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_owner_recent
  on public.activity_events(owner_id, created_at desc);
create index if not exists idx_activity_type_created
  on public.activity_events(event_type, created_at desc);

alter table public.activity_events enable row level security;
alter table public.activity_events force row level security;

drop policy if exists "activity_select_own" on public.activity_events;
create policy "activity_select_own"
  on public.activity_events for select
  using (auth.uid() = owner_id);

drop policy if exists "activity_insert_own" on public.activity_events;
create policy "activity_insert_own"
  on public.activity_events for insert
  with check (auth.uid() = owner_id);

-- ============================================================================
-- 7. Audio Assets Metadata (Matches Supabase Private Storage `jigyasa-audio`)
-- ============================================================================
create table if not exists public.audio_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  scope text not null check (scope in ('public', 'private')),
  cache_key text not null unique,
  storage_path text not null,
  mime_type text not null default 'audio/wav',
  characters integer not null default 0 check (characters >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_audio_owner
  on public.audio_assets(owner_id)
  where owner_id is not null;

alter table public.audio_assets enable row level security;
alter table public.audio_assets force row level security;

drop policy if exists "audio_select_public_or_own" on public.audio_assets;
create policy "audio_select_public_or_own"
  on public.audio_assets for select
  using (scope = 'public' or auth.uid() = owner_id);

drop policy if exists "audio_insert_own_private" on public.audio_assets;
create policy "audio_insert_own_private"
  on public.audio_assets for insert
  with check (scope = 'private' and auth.uid() = owner_id);

drop policy if exists "audio_delete_own_private" on public.audio_assets;
create policy "audio_delete_own_private"
  on public.audio_assets for delete
  using (scope = 'private' and auth.uid() = owner_id);

-- ============================================================================
-- 8. Usage Ledger & Global Budget Config (#12 Atomic Paid-Gate Foundation)
--    Learners can ONLY read their own daily spend; writes happen exclusively
--    via server-side service-role RPCs (`reserve_paid_budget` / `settle_paid_budget`).
-- ============================================================================
create table if not exists public.budget_config (
  id integer primary key check (id = 1),
  paid_enabled boolean not null default true,
  daily_user_cap_inr numeric(10, 4) not null default 5.0000,
  global_demo_cap_inr numeric(10, 4) not null default 250.0000,
  voice_pause_ratio numeric(4, 3) not null default 0.800,
  max_outlines_per_day integer not null default 3,
  max_sections_per_day integer not null default 12,
  max_mentor_turns_per_day integer not null default 25,
  max_tts_chars_per_day integer not null default 3000,
  max_stt_seconds_per_day integer not null default 120,
  updated_at timestamptz not null default now()
);

insert into public.budget_config (id) values (1) on conflict (id) do nothing;

alter table public.budget_config enable row level security;
alter table public.budget_config force row level security;

drop policy if exists "budget_config_read_authenticated" on public.budget_config;
create policy "budget_config_read_authenticated"
  on public.budget_config for select
  using (auth.role() = 'authenticated');

create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null unique,
  day_ist date not null default ((now() at time zone 'Asia/Kolkata')::date),
  operation text not null check (
    operation in ('mentor_turn', 'course_plan', 'section_expand', 'speech_transcribe', 'speech_synthesize')
  ),
  status text not null check (status in ('reserved', 'settled', 'released', 'unknown_timeout')),
  reserved_inr numeric(10, 6) not null default 0,
  actual_inr numeric(10, 6),
  input_tokens integer not null default 0,
  cached_input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  characters integer not null default 0,
  audio_seconds numeric(8, 2) not null default 0,
  model text,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index if not exists idx_usage_owner_day on public.usage_ledger(owner_id, day_ist);
create index if not exists idx_usage_status_day on public.usage_ledger(status, day_ist);
create index if not exists idx_usage_active_spend
  on public.usage_ledger(day_ist, owner_id)
  include (actual_inr, reserved_inr, operation)
  where status in ('reserved', 'settled', 'unknown_timeout');

alter table public.usage_ledger enable row level security;
alter table public.usage_ledger force row level security;

drop policy if exists "usage_select_own" on public.usage_ledger;
create policy "usage_select_own"
  on public.usage_ledger for select
  using (auth.uid() = owner_id);

-- ============================================================================
-- 9. Safe Public Leaderboard RPC (SECURITY DEFINER — aggregates ONLY, zero PII)
--    Returns non-sensitive aggregate progress stats ONLY for learners who kept
--    `show_on_leaderboard = true`. Never exposes emails, checkpoints, or private courses.
-- ============================================================================
create or replace function public.get_leaderboard(p_limit integer default 25)
returns table (
  learner_id uuid,
  display_name text,
  avatar_url text,
  courses_started bigint,
  courses_completed bigint,
  sections_completed bigint,
  lessons_completed bigint,
  published_courses bigint,
  points bigint
)
language sql
security definer
set search_path = public
as $$
  with enroll_stats as (
    select
      owner_id,
      count(*)::bigint as courses_started,
      count(*) filter (where status = 'completed')::bigint as courses_completed,
      coalesce(sum(sections_completed), 0)::bigint as sections_completed
    from public.course_enrollments
    group by owner_id
  ),
  lesson_stats as (
    select
      owner_id,
      count(*) filter (where is_completed)::bigint as lessons_completed
    from public.lesson_checkpoints
    group by owner_id
  ),
  pub_stats as (
    select
      owner_id,
      count(*)::bigint as published_courses
    from public.courses
    where visibility = 'public' and owner_id is not null
    group by owner_id
  )
  select
    p.id as learner_id,
    p.display_name,
    p.avatar_url,
    coalesce(e.courses_started, 0) as courses_started,
    coalesce(e.courses_completed, 0) as courses_completed,
    coalesce(e.sections_completed, 0) as sections_completed,
    coalesce(l.lessons_completed, 0) as lessons_completed,
    coalesce(pub.published_courses, 0) as published_courses,
    (
      coalesce(e.courses_completed, 0) * 50 +
      coalesce(l.lessons_completed, 0) * 40 +
      coalesce(e.sections_completed, 0) * 15 +
      coalesce(pub.published_courses, 0) * 25 +
      coalesce(e.courses_started, 0) * 5
    )::bigint as points
  from public.learner_profiles p
  left join enroll_stats e on e.owner_id = p.id
  left join lesson_stats l on l.owner_id = p.id
  left join pub_stats pub on pub.owner_id = p.id
  where p.show_on_leaderboard = true
  order by points desc, courses_completed desc, sections_completed desc, p.created_at asc
  limit least(greatest(coalesce(p_limit, 25), 1), 100);
$$;

grant execute on function public.get_leaderboard(integer) to anon, authenticated;

-- ============================================================================
-- 10. Atomic Budget Reservation & Settlement RPCs (#12 — called with service_role)
--     Single transaction locks `budget_config` row so concurrent serverless calls
--     can NEVER overspend either the per-user daily cap or the global demo cap.
-- ============================================================================
create or replace function public.reserve_paid_budget(
  p_owner_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_estimated_inr numeric,
  p_model text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cfg public.budget_config%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_existing public.usage_ledger%rowtype;
  v_user_spent numeric := 0;
  v_global_spent numeric := 0;
  v_op_count integer := 0;
  v_new_id uuid;
begin
  -- Serialize reservation checks cleanly across concurrent Netlify Lambdas
  select * into v_cfg from public.budget_config where id = 1 for update;
  if not found or not v_cfg.paid_enabled then
    return jsonb_build_object('ok', false, 'code', 'PAID_DISABLED');
  end if;

  -- Idempotency check
  select * into v_existing from public.usage_ledger where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
  end if;

  -- Sum global spent + active reservations (excludes released)
  select coalesce(sum(coalesce(actual_inr, reserved_inr)), 0)
    into v_global_spent
    from public.usage_ledger
   where status in ('reserved', 'settled', 'unknown_timeout');

  if v_global_spent + p_estimated_inr > v_cfg.global_demo_cap_inr then
    return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
  end if;

  if p_operation = 'speech_synthesize'
     and v_global_spent >= (v_cfg.global_demo_cap_inr * v_cfg.voice_pause_ratio) then
    return jsonb_build_object('ok', false, 'code', 'VOICE_PAUSED_AT_80_CAP');
  end if;

  -- Sum user daily spend (IST day)
  select coalesce(sum(coalesce(actual_inr, reserved_inr)), 0)
    into v_user_spent
    from public.usage_ledger
   where owner_id = p_owner_id
     and day_ist = v_today
     and status in ('reserved', 'settled', 'unknown_timeout');

  if v_user_spent + p_estimated_inr > v_cfg.daily_user_cap_inr then
    return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
  end if;

  -- Per-operation daily count guard
  select count(*) into v_op_count
    from public.usage_ledger
   where owner_id = p_owner_id
     and day_ist = v_today
     and operation = p_operation
     and status in ('reserved', 'settled', 'unknown_timeout');

  if (p_operation = 'course_plan' and v_op_count >= v_cfg.max_outlines_per_day)
     or (p_operation = 'section_expand' and v_op_count >= v_cfg.max_sections_per_day)
     or (p_operation = 'mentor_turn' and v_op_count >= v_cfg.max_mentor_turns_per_day) then
    return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
  end if;

  insert into public.usage_ledger (
    owner_id, idempotency_key, day_ist, operation, status, reserved_inr, model
  ) values (
    p_owner_id, p_idempotency_key, v_today, p_operation, 'reserved', p_estimated_inr, p_model
  )
  returning id into v_new_id;

  return jsonb_build_object(
    'ok', true,
    'reservationId', v_new_id,
    'userSpentInr', v_user_spent + p_estimated_inr,
    'userCapInr', v_cfg.daily_user_cap_inr
  );
end;
$$;

create or replace function public.settle_paid_budget(
  p_reservation_id uuid,
  p_status text,
  p_actual_inr numeric default null,
  p_input_tokens integer default 0,
  p_cached_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_characters integer default 0,
  p_audio_seconds numeric default 0
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.usage_ledger
     set status = p_status,
         actual_inr = case when p_status = 'released' then 0 else coalesce(p_actual_inr, reserved_inr) end,
         input_tokens = coalesce(p_input_tokens, 0),
         cached_input_tokens = coalesce(p_cached_input_tokens, 0),
         output_tokens = coalesce(p_output_tokens, 0),
         characters = coalesce(p_characters, 0),
         audio_seconds = coalesce(p_audio_seconds, 0),
         settled_at = now()
   where id = p_reservation_id;
end;
$$;

-- Restrict atomic budget RPCs strictly to service_role (never callable directly by browser/anon!)
revoke all on function public.reserve_paid_budget(uuid, text, text, numeric, text) from public, anon, authenticated;
revoke all on function public.settle_paid_budget(uuid, text, numeric, integer, integer, integer, integer, numeric) from public, anon, authenticated;

-- ============================================================================
-- 11. Private Storage Bucket for Audio Assets (`jigyasa-audio`)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('jigyasa-audio', 'jigyasa-audio', false)
on conflict (id) do nothing;

drop policy if exists "jigyasa_audio_public_read" on storage.objects;
create policy "jigyasa_audio_public_read"
  on storage.objects for select
  using (bucket_id = 'jigyasa-audio' and (storage.foldername(name))[1] = 'public');

drop policy if exists "jigyasa_audio_private_owner" on storage.objects;
create policy "jigyasa_audio_private_owner"
  on storage.objects for all
  using (
    bucket_id = 'jigyasa-audio'
    and (storage.foldername(name))[1] = 'private'
    and auth.uid()::text = (storage.foldername(name))[2]
  )
  with check (
    bucket_id = 'jigyasa-audio'
    and (storage.foldername(name))[1] = 'private'
    and auth.uid()::text = (storage.foldername(name))[2]
  );
