-- Migration 0013: Register two new interactive guided lessons (Maths Fractions & Physics Motion)
-- in public.guided_lessons so completing all 3 steps earns verified leaderboard points (+40 pts).

insert into public.guided_lessons (lesson_id, step_ids)
values
  ('fractions-visual', array['explore-halves', 'build-equivalent', 'compare-fractions']),
  ('motion-speed', array['explore-speed', 'build-target-run', 'convert-predict'])
on conflict (lesson_id) do update set step_ids = excluded.step_ids;
