-- Rollback for 202612290009_trusted_scores_and_limits.sql
-- Warning: this lets learners set their own scores and bypass usage counts again.
drop trigger if exists trg_enrollments_derive_totals on public.course_enrollments;
drop trigger if exists trg_checkpoints_derive_completion on public.lesson_checkpoints;
drop trigger if exists trg_courses_learner_rules on public.courses;
drop function if exists public.derive_enrollment_totals();
drop function if exists public.derive_checkpoint_completion();
drop function if exists public.enforce_learner_course_rules();
drop table if exists public.guided_lessons;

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

drop function if exists public.reserve_paid_budget(uuid, text, text, numeric, text, boolean);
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
alter table public.usage_ledger drop column if exists is_internal;
