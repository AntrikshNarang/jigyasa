-- Rollback for 202612290004_seed_curated_catalog.sql (stored outside supabase/migrations/)
delete from public.courses
where slug in (
  'newtons-laws-motion-en',
  'probability-bayes-en',
  'chemical-reactions-balancing-hi',
  'binary-search-recursion-hinglish',
  'git-branches-merge-en'
);
