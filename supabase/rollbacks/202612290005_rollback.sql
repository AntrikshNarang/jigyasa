-- Rollback for 202612290005_launch_quotas_and_catalog_cleanup.sql
-- Restores the original ₹5/user/day budget_config defaults.
-- (To restore the unreviewed `compound-interest-hi` draft row if ever needed, re-apply 202612290002.)

update public.budget_config
   set daily_user_cap_inr = 5.0000,
       max_outlines_per_day = 3,
       max_sections_per_day = 12,
       max_mentor_turns_per_day = 25,
       max_tts_chars_per_day = 3000,
       max_stt_seconds_per_day = 120,
       updated_at = now()
 where id = 1;
