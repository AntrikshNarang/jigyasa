-- Rollback for 202612290011_hosted_role_grants.sql
revoke select on table
  public.courses,
  public.audio_assets,
  public.course_translations,
  public.course_section_translations,
  public.guided_lessons
from anon;

revoke select, insert, update, delete on table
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
from authenticated;
