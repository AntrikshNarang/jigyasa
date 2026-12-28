-- Rollback for 202612290003_publish_immutability_and_burst_guard.sql
drop trigger if exists trg_courses_publish_immutability on public.courses;
drop function if exists public.enforce_published_course_immutability();
drop index if exists public.idx_usage_owner_recent_burst;

drop policy if exists "courses_update_own" on public.courses;
create policy "courses_update_own"
  on public.courses for update
  using (auth.uid() = owner_id and visibility in ('private', 'public'))
  with check (auth.uid() = owner_id and visibility in ('private', 'public') and reviewed = false);

drop policy if exists "courses_delete_own" on public.courses;
create policy "courses_delete_own"
  on public.courses for delete
  using (auth.uid() = owner_id and visibility in ('private', 'public'));
