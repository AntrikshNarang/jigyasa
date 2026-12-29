-- Migration 0012: Persist learner's default AI tutor voice preset on learner_profiles.
-- Additive and backward-compatible: existing rows default to 'ritu' (ritu_hi_edtech).

alter table public.learner_profiles
  add column if not exists preferred_voice text not null default 'ritu'
  check (preferred_voice in ('ritu', 'shubh'));
