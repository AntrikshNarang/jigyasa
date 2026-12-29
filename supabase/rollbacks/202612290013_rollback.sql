-- Rollback 0013: Remove fractions-visual and motion-speed from public.guided_lessons.

delete from public.guided_lessons
where lesson_id in ('fractions-visual', 'motion-speed');
