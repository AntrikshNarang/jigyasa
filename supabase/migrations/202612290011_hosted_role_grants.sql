-- Version: 202612290011
-- Explicit least-privilege SQL GRANTs for `anon`, `authenticated`, and `service_role` on hosted Supabase.
-- Hosted projects running `supabase db push` as `postgres` do not automatically grant table privileges
-- to PostgREST roles even when `FORCE ROW LEVEL SECURITY` policies exist.
-- Rollback script: supabase/rollbacks/202612290011_rollback.sql

grant usage on schema public to anon, authenticated, service_role;

-- 1. Service role (server-only admin client): full operational access on all tables, views, and budget RPCs
grant all on table
  public.learner_profiles,
  public.courses,
  public.course_enrollments,
  public.lesson_checkpoints,
  public.mentor_threads,
  public.activity_events,
  public.audio_assets,
  public.budget_config,
  public.usage_ledger,
  public.course_translations,
  public.course_section_translations,
  public.guided_lessons
to service_role;

grant select on table
  public.platform_token_usage_daily,
  public.user_token_usage_summary
to service_role;

grant execute on function public.reserve_paid_budget(uuid, text, text, numeric, text, boolean) to service_role;
grant execute on function public.settle_paid_budget(uuid, text, numeric, integer, integer, integer, integer, numeric) to service_role;
grant execute on function public.get_leaderboard(integer) to anon, authenticated, service_role;
grant execute on function public.get_course_stats(uuid[]) to anon, authenticated, service_role;
grant execute on function public.get_course_available_languages(uuid[]) to anon, authenticated, service_role;

-- 2. Anon role (guests): strictly read-only on public/curated content & metadata (gated by FORCE RLS)
grant select on table
  public.courses,
  public.audio_assets,
  public.course_translations,
  public.course_section_translations,
  public.guided_lessons
to anon;

-- 3. Authenticated role (signed-in learners): least-privilege CRUD gated strictly by FORCE RLS & triggers
grant select, insert, update on table public.learner_profiles to authenticated;
grant select, insert, update, delete on table public.courses to authenticated;
grant select, insert, update, delete on table public.course_enrollments to authenticated;
grant select, insert, update, delete on table public.lesson_checkpoints to authenticated;
grant select, insert, update, delete on table public.mentor_threads to authenticated;
grant select, insert on table public.activity_events to authenticated;
grant select, insert, delete on table public.audio_assets to authenticated;
grant select on table
  public.budget_config,
  public.usage_ledger,
  public.course_translations,
  public.course_section_translations,
  public.guided_lessons
to authenticated;
