-- Version: 202612290005
-- 1) Safely remove the unreviewed `compound-interest-hi` draft seeded by 0002 without mutating
--    already-pulled migration 0002 (keeps teammate local DBs & hosted DB in clean lockstep).
-- 2) Align launch daily allowance to ₹15.00/user/day with balanced per-day operation caps
--    while keeping the rolling 60s burst guard (8 actions/min) and ₹250 global demo cap active.
-- Rollback script: supabase/rollbacks/202612290005_rollback.sql

delete from public.courses
 where slug = 'compound-interest-hi'
   and visibility = 'curated'
   and reviewed = false;

update public.budget_config
   set daily_user_cap_inr = 15.0000,
       max_outlines_per_day = 8,
       max_sections_per_day = 30,
       max_mentor_turns_per_day = 60,
       max_tts_chars_per_day = 6000,
       max_stt_seconds_per_day = 240,
       updated_at = now()
 where id = 1;
