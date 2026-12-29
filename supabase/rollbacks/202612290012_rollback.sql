-- Rollback 0012: Remove preferred_voice column from learner_profiles.

alter table public.learner_profiles
  drop column if exists preferred_voice;
