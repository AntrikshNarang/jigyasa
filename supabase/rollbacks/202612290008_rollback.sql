-- Rollback for 202612290008_multilingual_courses_and_translations.sql
drop function if exists public.get_course_available_languages(uuid[]);
drop table if exists public.course_section_translations;
drop table if exists public.course_translations;
alter table public.course_enrollments drop column if exists preferred_content_language;
alter table public.budget_config drop column if exists max_translations_per_day;
