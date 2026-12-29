-- Rollback for 202612290007_platform_ops_and_course_stats.sql
drop function if exists public.get_course_stats(uuid[]);
drop view if exists public.user_token_usage_summary;
drop view if exists public.platform_token_usage_daily;
