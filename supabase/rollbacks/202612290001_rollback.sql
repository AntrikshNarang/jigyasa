-- Clean rollback for 202612290001_initial_schema_rls.sql
-- WARNING: Destructive — drops all Jigyasa application tables & RPCs. Only run intentionally!

drop policy if exists "jigyasa_audio_private_owner" on storage.objects;
drop policy if exists "jigyasa_audio_public_read" on storage.objects;

drop function if exists public.settle_paid_budget(uuid, text, numeric, integer, integer, integer, integer, numeric);
drop function if exists public.reserve_paid_budget(uuid, text, text, numeric, text);
drop function if exists public.get_leaderboard(integer);

drop table if exists public.usage_ledger;
drop table if exists public.budget_config;
drop table if exists public.audio_assets;
drop table if exists public.activity_events;
drop table if exists public.mentor_threads;
drop table if exists public.lesson_checkpoints;
drop table if exists public.course_enrollments;
drop table if exists public.courses;
drop table if exists public.learner_profiles;
