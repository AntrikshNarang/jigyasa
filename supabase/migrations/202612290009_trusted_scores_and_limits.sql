-- Trustworthy leaderboard totals and usage limits.
-- 1) Work out progress totals from the saved answers instead of trusting numbers sent by the browser.
-- 2) Limit how many of a learner's own courses can earn points per day, and refuse incomplete published courses.
-- 3) Mark internal AI steps with a server-only flag. Request IDs chosen by the browser no longer affect limits.
-- Apply before deploying the matching server code. Older server code keeps working, but counts internal steps.
-- Rollback script: supabase/rollbacks/202612290009_rollback.sql

-- ============================================================================
-- 1. Course progress totals come from the course's own answers
-- ============================================================================
create or replace function public.derive_enrollment_totals()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_course public.courses%rowtype;
  v_total integer := 0;
  v_completed integer := 0;
begin
  -- Runs with the learner's own access, so it cannot reveal another learner's private course.
  select * into v_course from public.courses where id = new.course_id;
  if found and jsonb_typeof(v_course.outline_json) = 'array' then
    select
      count(*),
      count(*) filter (
        where v_course.sections_json -> item.id ->> 'correctOptionId'
          = new.progress_json -> item.id ->> 'lastAttempt'
      )
    into v_total, v_completed
    from (
      select distinct o ->> 'id' as id
      from jsonb_array_elements(v_course.outline_json) o
      where o ->> 'id' is not null and coalesce(o ->> 'skipped', 'false') <> 'true'
    ) item;
  end if;

  new.sections_total := v_total;
  new.sections_completed := v_completed;
  if v_total > 0 and v_completed >= v_total then
    new.status := 'completed';
    new.completed_at := coalesce(case when tg_op = 'UPDATE' then old.completed_at end, now());
  else
    new.status := 'in_progress';
    new.completed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enrollments_derive_totals on public.course_enrollments;
create trigger trg_enrollments_derive_totals
  before insert or update on public.course_enrollments
  for each row
  execute function public.derive_enrollment_totals();

-- ============================================================================
-- 2. Guided lesson completion comes from known steps
-- ============================================================================
-- Add a row here whenever a guided lesson is published. Unknown lessons are saved but earn no points.
create table if not exists public.guided_lessons (
  lesson_id text primary key check (char_length(lesson_id) between 1 and 64),
  step_ids text[] not null check (cardinality(step_ids) > 0)
);
alter table public.guided_lessons enable row level security;
alter table public.guided_lessons force row level security;
drop policy if exists "guided_lessons_read" on public.guided_lessons;
create policy "guided_lessons_read" on public.guided_lessons for select using (true);
revoke all on public.guided_lessons from anon, authenticated;
grant select on public.guided_lessons to anon, authenticated;

insert into public.guided_lessons (lesson_id, step_ids)
values ('lb-health', array['learn-failover', 'draw-backup', 'test-transfer'])
on conflict (lesson_id) do update set step_ids = excluded.step_ids;

create or replace function public.derive_checkpoint_completion()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_steps text[];
  v_done jsonb := coalesce(
    new.checkpoint_json -> 'checkpoint' -> 'completedStepIds',
    new.checkpoint_json -> 'completedStepIds'
  );
begin
  select step_ids into v_steps from public.guided_lessons where lesson_id = new.lesson_id;
  if not found then
    new.is_completed := false;
    return new;
  end if;
  new.total_steps := cardinality(v_steps);
  select count(*) into new.completed_steps
    from unnest(v_steps) step
   where jsonb_typeof(v_done) = 'array' and v_done ? step;
  new.is_completed := new.completed_steps >= new.total_steps;
  return new;
end;
$$;

drop trigger if exists trg_checkpoints_derive_completion on public.lesson_checkpoints;
create trigger trg_checkpoints_derive_completion
  before insert or update on public.lesson_checkpoints
  for each row
  execute function public.derive_checkpoint_completion();

-- ============================================================================
-- 3. Learner courses keep a real creation time and are complete before publishing
-- ============================================================================
create or replace function public.enforce_learner_course_rules()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visibility = 'curated' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  elsif auth.uid() is not null then
    new.created_at := now();
  end if;

  if jsonb_typeof(new.outline_json) is distinct from 'array'
     or jsonb_array_length(new.outline_json) not between 1 and 6 then
    raise exception 'A course needs 1 to 6 sections' using errcode = '22023';
  end if;

  if new.visibility = 'public' and (tg_op = 'INSERT' or old.visibility <> 'public') and (
    not exists (
      select 1 from jsonb_array_elements(new.outline_json) o where coalesce(o ->> 'skipped', 'false') <> 'true'
    ) or exists (
      select 1 from jsonb_array_elements(new.outline_json) o
      where coalesce(o ->> 'skipped', 'false') <> 'true'
        and new.sections_json -> (o ->> 'id') ->> 'correctOptionId' is null
    )
  ) then
    raise exception 'Every section must be ready before publishing' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_courses_learner_rules on public.courses;
create trigger trg_courses_learner_rules
  before insert or update on public.courses
  for each row
  execute function public.enforce_learner_course_rules();

-- ============================================================================
-- 4. Leaderboard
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
  with own_courses as (
    -- A learner's own courses count only up to the daily outline allowance, so making
    -- empty courses through the API earns no more than using the app does.
    select
      id,
      visibility,
      owner_id,
      row_number() over (
        partition by owner_id, (created_at at time zone 'Asia/Kolkata')::date
        order by created_at, id
      ) as day_rank
    from public.courses
    where owner_id is not null
  ),
  daily_limit as (
    select coalesce((select max_outlines_per_day from public.budget_config where id = 1), 8) as courses
  ),
  enroll_stats as (
    select
      e.owner_id,
      count(*)::bigint as courses_started,
      count(*) filter (where e.status = 'completed')::bigint as courses_completed,
      coalesce(sum(e.sections_completed), 0)::bigint as sections_completed
    from public.course_enrollments e
    left join own_courses o on o.id = e.course_id and o.owner_id = e.owner_id
    cross join daily_limit
    where o.id is null or o.day_rank <= daily_limit.courses
    group by e.owner_id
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
    from own_courses
    cross join daily_limit
    where visibility = 'public' and day_rank <= daily_limit.courses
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

-- Correct any totals saved before this migration.
update public.course_enrollments set progress_json = progress_json;
update public.lesson_checkpoints set checkpoint_json = checkpoint_json;

-- ============================================================================
-- 5. Internal AI steps are marked by the server, never by the request ID
-- ============================================================================
alter table public.usage_ledger add column if not exists is_internal boolean not null default false;

drop function if exists public.reserve_paid_budget(uuid, text, text, numeric, text);
create or replace function public.reserve_paid_budget(
  p_owner_id uuid,
  p_operation text,
  p_idempotency_key text,
  p_estimated_inr numeric,
  p_model text default null,
  p_internal boolean default false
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

  if not p_internal then
    select count(*) into v_burst_count
      from public.usage_ledger
     where owner_id = p_owner_id
       and created_at >= now() - interval '60 seconds'
       and status in ('reserved', 'settled', 'unknown_timeout')
       and not is_internal;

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
    if not p_internal then
      select count(*) into v_op_count
        from public.usage_ledger
       where owner_id = p_owner_id
         and day_ist = v_today
         and operation = p_operation
         and status in ('reserved', 'settled', 'unknown_timeout')
         and not is_internal;

      if (p_operation = 'course_plan' and v_op_count >= v_cfg.max_outlines_per_day)
         or (p_operation = 'section_expand' and v_op_count >= v_cfg.max_sections_per_day)
         or (p_operation = 'mentor_turn' and v_op_count >= v_cfg.max_mentor_turns_per_day) then
        return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
      end if;
    end if;
  end if;

  insert into public.usage_ledger (
    owner_id, idempotency_key, day_ist, operation, status, reserved_inr, model, is_internal
  ) values (
    p_owner_id, p_idempotency_key, v_today, p_operation, 'reserved', p_estimated_inr, p_model, p_internal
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

revoke all on function public.reserve_paid_budget(uuid, text, text, numeric, text, boolean) from public, anon, authenticated;
grant execute on function public.reserve_paid_budget(uuid, text, text, numeric, text, boolean) to service_role;
