-- Version: 202612290003
-- 1) Enforce permanent one-way course publishing (`private -> public`) & immutable published content
--    so enrolled learners never lose access or have quiz progress broken.
--    (Keeps clean seam for a future `'unlisted'` state without breaking existing schema.)
-- 2) Add cross-instance rolling-60s burst guard + daily TTS/STT caps inside `reserve_paid_budget()`.
-- Rollback script: supabase/rollbacks/202612290003_rollback.sql

-- ============================================================================
-- 1. Permanent Publish Immutability (`private -> public`)
-- ============================================================================
create or replace function public.enforce_published_course_immutability()
returns trigger
language plpgsql
as $$
begin
  if old.visibility = 'curated' then
    raise exception 'Curated courses are read-only via learner policies'
      using errcode = '42501';
  end if;

  if old.visibility = 'public' or old.published_at is not null then
    if new.visibility = 'private' then
      raise exception 'Published courses cannot be reverted to private'
        using errcode = '22023';
    end if;
    if new.outline_json is distinct from old.outline_json
       or new.sections_json is distinct from old.sections_json
       or new.goal is distinct from old.goal
       or new.locale is distinct from old.locale
       or new.course_language is distinct from old.course_language then
      raise exception 'Published course content is immutable once published'
        using errcode = '22023';
    end if;
  end if;

  if old.visibility = 'private' and new.visibility = 'public' and new.published_at is null then
    new.published_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_courses_publish_immutability on public.courses;
create trigger trg_courses_publish_immutability
  before update on public.courses
  for each row
  execute function public.enforce_published_course_immutability();

-- Restrict owner UPDATE / DELETE strictly to private drafts (publishing transitions private -> public once)
drop policy if exists "courses_update_own" on public.courses;
create policy "courses_update_own"
  on public.courses for update
  using (auth.uid() = owner_id and visibility = 'private')
  with check (auth.uid() = owner_id and visibility in ('private', 'public') and reviewed = false);

drop policy if exists "courses_delete_own" on public.courses;
create policy "courses_delete_own"
  on public.courses for delete
  using (auth.uid() = owner_id and visibility = 'private');

-- ============================================================================
-- 2. Upgrade `reserve_paid_budget()` with Rolling 60s Burst Guard + Voice Caps
-- ============================================================================
create index if not exists idx_usage_owner_recent_burst
  on public.usage_ledger(owner_id, created_at desc)
  where status in ('reserved', 'settled', 'unknown_timeout');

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
  -- Serialize reservation checks cleanly across concurrent serverless instances (~1-3ms lock)
  select * into v_cfg from public.budget_config where id = 1 for update;
  if not found or not v_cfg.paid_enabled then
    return jsonb_build_object('ok', false, 'code', 'PAID_DISABLED');
  end if;

  -- Idempotency check
  select * into v_existing from public.usage_ledger where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT');
  end if;

  -- Rolling 60-second burst guard per user (counts top-level user actions, excludes internal check/repair sub-steps)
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

  -- Sum user daily spend (canonical IST day)
  select coalesce(sum(coalesce(actual_inr, reserved_inr)), 0)
    into v_user_spent
    from public.usage_ledger
   where owner_id = p_owner_id
     and day_ist = v_today
     and status in ('reserved', 'settled', 'unknown_timeout');

  if v_user_spent + p_estimated_inr > v_cfg.daily_user_cap_inr then
    return jsonb_build_object('ok', false, 'code', 'QUOTA_EXCEEDED');
  end if;

  -- Per-operation daily count & voice volume guards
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
