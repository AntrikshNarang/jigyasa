-- Version: 202612290008
-- 1) Expand `courses.course_language` to all 12 supported Indian/English content languages.
-- 2) Add linked lazy translation cache tables (`course_translations`, `course_section_translations`)
--    keyed by canonical `course_id` so `/leaderboard` never double-counts variants and `/explore`
--    stays deduplicated with `+N langs` badges.
-- 3) Add `preferred_content_language` on `course_enrollments`, meter translation ops inside
--    `usage_ledger` + `budget_config` + `reserve_paid_budget()`, and expose safe public
--    `get_course_available_languages()` RPC.
-- Rollback script: supabase/rollbacks/202612290008_rollback.sql

-- ============================================================================
-- 1. Expand `courses.course_language` & `course_enrollments.preferred_content_language`
-- ============================================================================
alter table public.courses
  drop constraint if exists courses_course_language_check;

alter table public.courses
  add constraint courses_course_language_check
  check (course_language in ('en','hi','hinglish','bn','gu','kn','ml','mr','od','pa','ta','te'));

alter table public.course_enrollments
  add column if not exists preferred_content_language text
  check (
    preferred_content_language is null
    or preferred_content_language in ('en','hi','hinglish','bn','gu','kn','ml','mr','od','pa','ta','te')
  );

-- ============================================================================
-- 2. Outer Course Outline Translation Cache (Shared, Server-Written via service_role)
-- ============================================================================
create table if not exists public.course_translations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  target_language text not null check (
    target_language in ('en','hi','hinglish','bn','gu','kn','ml','mr','od','pa','ta','te')
  ),
  title text not null check (char_length(trim(title)) between 1 and 240),
  goal text not null check (char_length(goal) <= 700),
  outline_json jsonb not null,
  provider_model text not null default 'sarvam-105b',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, target_language)
);

create index if not exists idx_course_translations_course
  on public.course_translations(course_id, target_language);

alter table public.course_translations enable row level security;
alter table public.course_translations force row level security;

drop policy if exists "course_translations_select_visible" on public.course_translations;
create policy "course_translations_select_visible"
  on public.course_translations for select
  using (
    exists (
      select 1 from public.courses c
       where c.id = course_translations.course_id
         and (c.visibility in ('public', 'curated') or c.owner_id = auth.uid())
    )
  );

-- ============================================================================
-- 3. Lazy Per-Section Translation Cache (Shared, Server-Written via service_role)
-- ============================================================================
create table if not exists public.course_section_translations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  section_id text not null check (char_length(section_id) between 1 and 64),
  target_language text not null check (
    target_language in ('en','hi','hinglish','bn','gu','kn','ml','mr','od','pa','ta','te')
  ),
  overlay_json jsonb not null,
  provider_model text not null default 'sarvam-105b',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, section_id, target_language)
);

create index if not exists idx_section_translations_lookup
  on public.course_section_translations(course_id, section_id, target_language);

alter table public.course_section_translations enable row level security;
alter table public.course_section_translations force row level security;

drop policy if exists "section_translations_select_visible" on public.course_section_translations;
create policy "section_translations_select_visible"
  on public.course_section_translations for select
  using (
    exists (
      select 1 from public.courses c
       where c.id = course_section_translations.course_id
         and (c.visibility in ('public', 'curated') or c.owner_id = auth.uid())
    )
  );

-- ============================================================================
-- 4. Safe Public Available-Languages RPC (for `/explore` `+N langs` badges)
-- ============================================================================
create or replace function public.get_course_available_languages(p_course_ids uuid[] default null)
returns table (
  course_id uuid,
  languages text[]
)
language sql
security definer
set search_path = public
as $$
  select
    t.course_id,
    array_agg(distinct t.target_language order by t.target_language) as languages
  from public.course_translations t
  join public.courses c on c.id = t.course_id
  where c.visibility in ('public', 'curated')
    and (p_course_ids is null or t.course_id = any(p_course_ids))
  group by t.course_id;
$$;

revoke all on function public.get_course_available_languages(uuid[]) from public;
grant execute on function public.get_course_available_languages(uuid[]) to anon, authenticated;

-- ============================================================================
-- 5. Meter `course_translate` & `section_translate` Inside `usage_ledger` & Budget RPC
-- ============================================================================
alter table public.budget_config
  add column if not exists max_translations_per_day integer not null default 20;

alter table public.usage_ledger
  drop constraint if exists usage_ledger_operation_check;

alter table public.usage_ledger
  add constraint usage_ledger_operation_check
  check (
    operation in (
      'mentor_turn',
      'course_plan',
      'section_expand',
      'course_translate',
      'section_translate',
      'speech_transcribe',
      'speech_synthesize'
    )
  );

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
  v_burst_count integer := 0;
  v_tts_chars bigint := 0;
  v_stt_seconds numeric := 0;
  v_new_id uuid;
begin
  select * into v_cfg from public.budget_config where id = 1 for update;
  if not found or not v_cfg.paid_enabled then
    return jsonb_build_object('ok', false, 'code', 'PAID_DISABLED');
  end if;

  select * into v_existing from public.usage_ledger where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
  end if;

  if p_idempotency_key !~ '-(check|rewrite|rewrite-check|repair-[0-9]+|repair-check-[0-9]+)$' then
    select count(*) into v_burst_count
      from public.usage_ledger
     where owner_id = p_owner_id
       and created_at >= now() - interval '60 seconds'
       and status in ('reserved', 'settled', 'unknown_timeout')
       and idempotency_key !~ '-(check|rewrite|rewrite-check|repair-[0-9]+|repair-check-[0-9]+)$';

    if v_burst_count >= 8 then
      return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED');
    end if;
  end if;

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

  select coalesce(sum(coalesce(actual_inr, reserved_inr)), 0)
    into v_user_spent
    from public.usage_ledger
   where owner_id = p_owner_id
     and day_ist = v_today
     and status in ('reserved', 'settled', 'unknown_timeout');

  if v_user_spent + p_estimated_inr > v_cfg.daily_user_cap_inr then
    return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
  end if;

  if p_operation = 'speech_synthesize' then
    select coalesce(sum(characters), 0) into v_tts_chars
      from public.usage_ledger
     where owner_id = p_owner_id
       and day_ist = v_today
       and operation = 'speech_synthesize'
       and status in ('reserved', 'settled', 'unknown_timeout');
    if v_tts_chars >= v_cfg.max_tts_chars_per_day then
      return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
    end if;
  elsif p_operation = 'speech_transcribe' then
    select coalesce(sum(audio_seconds), 0) into v_stt_seconds
      from public.usage_ledger
     where owner_id = p_owner_id
       and day_ist = v_today
       and operation = 'speech_transcribe'
       and status in ('reserved', 'settled', 'unknown_timeout');
    if v_stt_seconds >= v_cfg.max_stt_seconds_per_day then
      return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
    end if;
  elsif p_operation in ('course_translate', 'section_translate') then
    select count(*) into v_op_count
      from public.usage_ledger
     where owner_id = p_owner_id
       and day_ist = v_today
       and operation in ('course_translate', 'section_translate')
       and status in ('reserved', 'settled', 'unknown_timeout');
    if v_op_count >= coalesce(v_cfg.max_translations_per_day, 20) then
      return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
    end if;
  else
    if p_idempotency_key !~ '-(check|rewrite|rewrite-check|repair-[0-9]+|repair-check-[0-9]+)$' then
      select count(*) into v_op_count
        from public.usage_ledger
       where owner_id = p_owner_id
         and day_ist = v_today
         and operation = p_operation
         and status in ('reserved', 'settled', 'unknown_timeout')
         and idempotency_key !~ '-(check|rewrite|rewrite-check|repair-[0-9]+|repair-check-[0-9]+)$';

      if (p_operation = 'course_plan' and v_op_count >= v_cfg.max_outlines_per_day)
         or (p_operation = 'section_expand' and v_op_count >= v_cfg.max_sections_per_day)
         or (p_operation = 'mentor_turn' and v_op_count >= v_cfg.max_mentor_turns_per_day) then
        return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
      end if;
    end if;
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

revoke all on function public.reserve_paid_budget(uuid, text, text, numeric, text) from public, anon, authenticated;
