-- Version: 202612290007
-- 1) Admin-only platform-wide & per-user token/spend summary views over `usage_ledger`
--    (revoked from anon/authenticated so learners never see platform or other users' spend).
-- 2) Safe public aggregate `get_course_stats()` RPC (SECURITY DEFINER, zero PII) returning
--    enrolled & completed counts for public/curated courses.
-- Rollback script: supabase/rollbacks/202612290007_rollback.sql

-- ============================================================================
-- 1. Platform & Per-User Token Usage Views (Admin / Service-Role Only)
-- ============================================================================
create or replace view public.platform_token_usage_daily as
select
  day_ist,
  operation,
  coalesce(model, 'unknown') as model,
  count(*)::bigint as requests,
  coalesce(sum(input_tokens), 0)::bigint as input_tokens,
  coalesce(sum(cached_input_tokens), 0)::bigint as cached_input_tokens,
  coalesce(sum(output_tokens), 0)::bigint as output_tokens,
  coalesce(sum(characters), 0)::bigint as characters,
  coalesce(sum(audio_seconds), 0)::numeric(12, 2) as audio_seconds,
  coalesce(sum(coalesce(actual_inr, reserved_inr)), 0)::numeric(12, 6) as spend_inr
from public.usage_ledger
where status in ('reserved', 'settled', 'unknown_timeout')
group by day_ist, operation, coalesce(model, 'unknown')
order by day_ist desc, spend_inr desc;

create or replace view public.user_token_usage_summary as
select
  u.owner_id,
  p.display_name,
  count(*)::bigint as total_requests,
  coalesce(sum(u.input_tokens), 0)::bigint as total_input_tokens,
  coalesce(sum(u.cached_input_tokens), 0)::bigint as total_cached_input_tokens,
  coalesce(sum(u.output_tokens), 0)::bigint as total_output_tokens,
  coalesce(sum(u.characters), 0)::bigint as total_characters,
  coalesce(sum(u.audio_seconds), 0)::numeric(12, 2) as total_audio_seconds,
  coalesce(sum(coalesce(u.actual_inr, u.reserved_inr)), 0)::numeric(12, 6) as total_spend_inr,
  max(u.created_at) as last_used_at
from public.usage_ledger u
left join public.learner_profiles p on p.id = u.owner_id
where u.status in ('reserved', 'settled', 'unknown_timeout')
group by u.owner_id, p.display_name
order by total_spend_inr desc;

revoke all on public.platform_token_usage_daily from public, anon, authenticated;
revoke all on public.user_token_usage_summary from public, anon, authenticated;

-- ============================================================================
-- 2. Safe Public Per-Course Aggregate Stats RPC (Zero PII)
-- ============================================================================
create or replace function public.get_course_stats(p_course_ids uuid[] default null)
returns table (
  course_id uuid,
  enrolled_count bigint,
  completed_count bigint
)
language sql
security definer
set search_path = public
as $$
  select
    e.course_id,
    count(*)::bigint as enrolled_count,
    count(*) filter (where e.status = 'completed')::bigint as completed_count
  from public.course_enrollments e
  join public.courses c on c.id = e.course_id
  where c.visibility in ('public', 'curated')
    and (p_course_ids is null or e.course_id = any(p_course_ids))
  group by e.course_id;
$$;

revoke all on function public.get_course_stats(uuid[]) from public;
grant execute on function public.get_course_stats(uuid[]) to anon, authenticated;
