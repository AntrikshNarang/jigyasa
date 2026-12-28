#!/usr/bin/env node
/**
 * Promotes human-approved staged courses from `src/content/curated-courses.staging.json`
 * into `src/content/curated-courses.json` and compiles an idempotent SQL seed migration.
 *
 * Usage:
 *   node scripts/promote-curated-courses.mjs --dry-run <slug1> <slug2> ...
 *   node scripts/promote-curated-courses.mjs <slug1> <slug2> ...
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const slugs = args.filter(a => !a.startsWith('--'))

if (slugs.length === 0) {
  console.error('Usage: node scripts/promote-curated-courses.mjs [--dry-run] <slug1> [slug2 ...]')
  process.exit(1)
}

const repoRoot = process.cwd()
const stagingPath = resolve(repoRoot, 'src/content/curated-courses.staging.json')
const curatedPath = resolve(repoRoot, 'src/content/curated-courses.json')
const migrationPath = resolve(repoRoot, 'supabase/migrations/202612290004_seed_curated_catalog.sql')

const staging = JSON.parse(readFileSync(stagingPath, 'utf8'))
const byId = new Map(staging.courses.map(c => [c.id, c]))

const selected = []
for (const slug of slugs) {
  const course = byId.get(slug)
  if (!course) {
    console.error(`Unknown staged slug: ${slug}`)
    process.exit(1)
  }
  const { qualitySummary: _qs, ...cleanCourse } = course
  selected.push({ ...cleanCourse, reviewed: true })
}

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`
}

const sqlParts = [
  '-- Seed human-approved Phase 3 curated public courses from src/content/curated-courses.json.',
  '-- Version: 202612290004',
  '-- Idempotent: uses ON CONFLICT (slug) DO UPDATE so approved catalog upgrades cleanly.',
  '',
  'alter table public.courses disable trigger trg_courses_publish_immutability;',
  '',
]

for (const c of selected) {
  const totalMin = c.outline.reduce((sum, o) => sum + (o.estimatedMinutes || 3), 0)
  const outlineJson = JSON.stringify(c.outline, null, 2)
  const sectionsJson = JSON.stringify(c.sections, null, 2)
  sqlParts.push(`insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  ${sqlLiteral(c.id)},
  null,
  'curated',
  ${sqlLiteral(c.topic)},
  ${sqlLiteral(c.title || `${c.topic}: ${c.goal}`)},
  ${sqlLiteral(c.goal)},
  ${sqlLiteral(c.locale)},
  ${sqlLiteral(c.courseLanguage ?? c.locale)},
  ${totalMin},
  $outline$${outlineJson}$outline$::jsonb,
  $sections$${sectionsJson}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();
`)
}

sqlParts.push('alter table public.courses enable trigger trg_courses_publish_immutability;')
sqlParts.push('')

if (dryRun) {
  console.log(`[DRY RUN] Would promote ${selected.length} courses (${selected.reduce((s, c) => s + c.outline.length, 0)} sections):`)
  for (const c of selected) {
    console.log(`  - ${c.id} (${c.topic} · ${c.courseLanguage ?? c.locale} · ${c.outline.length} sections)`)
  }
  console.log(`[DRY RUN] SQL migration size: ${sqlParts.join('\n').length} bytes`)
  process.exit(0)
}

const curatedPayload = {
  schemaVersion: 2,
  note: 'Human-approved Sarvam-generated & blind-verified multi-module curated public courses.',
  updatedAt: new Date().toISOString(),
  courses: selected,
}

writeFileSync(curatedPath, JSON.stringify(curatedPayload, null, 2) + '\n', 'utf8')
writeFileSync(migrationPath, sqlParts.join('\n'), 'utf8')
console.log(`Promoted ${selected.length} courses to src/content/curated-courses.json and ${migrationPath}`)
