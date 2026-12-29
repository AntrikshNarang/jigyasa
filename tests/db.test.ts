import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GET as getCheckpoint,
  PUT as putCheckpoint,
} from '../src/app/api/progress/checkpoints/[lessonId]/route.ts'
import {
  GET as getSavedCourses,
  POST as postSavedCourse,
} from '../src/app/api/courses/saved/route.ts'
import { PATCH as patchSavedCourse } from '../src/app/api/courses/saved/[courseId]/route.ts'
import { GET as getCommunityCourses } from '../src/app/api/courses/community/route.ts'
import {
  GET as getMentorThreadRoute,
  PUT as putMentorThreadRoute,
} from '../src/app/api/mentor/threads/route.ts'
import { GET as getUsageSummaryRoute } from '../src/app/api/usage/summary/route.ts'
import {
  GET as getProfileRoute,
  PATCH as patchProfileRoute,
} from '../src/app/api/profile/route.ts'
import { GET as getLeaderboardRoute } from '../src/app/api/leaderboard/route.ts'
import { getBundledCuratedCourses } from '../src/server/db/courses.ts'
import {
  currentIstDateString,
  isMissingSchemaError,
  nextMidnightIstIso,
  PatchCourseInputSchema,
  SaveCourseInputSchema,
  SaveMentorThreadInputSchema,
} from '../src/server/db/helpers.ts'
import { hasBrokenUnit } from '../src/learning/planner.ts'
import { invalidMath } from '../src/learning/plannerQuality.ts'
import { computeSarvamOperationInr } from '../src/server/policy/cost.ts'
import { checkSlidingWindowRateLimit } from '../src/server/policy/rate-limit.ts'

describe('Supabase DB schema migrations & RLS invariants', () => {
  const migrationsDir = resolve(process.cwd(), 'supabase/migrations')
  const rollbacksDir = resolve(process.cwd(), 'supabase/rollbacks')
  const schemaSql = readFileSync(
    resolve(migrationsDir, '202612290001_initial_schema_rls.sql'),
    'utf8',
  )
  const rollbackSql = readFileSync(
    resolve(rollbacksDir, '202612290001_rollback.sql'),
    'utf8',
  )
  const seedSql = readFileSync(
    resolve(migrationsDir, '202612290002_seed_curated_courses.sql'),
    'utf8',
  )
  const immutabilitySql = readFileSync(
    resolve(migrationsDir, '202612290003_publish_immutability_and_burst_guard.sql'),
    'utf8',
  )
  const immutabilityRollbackSql = readFileSync(
    resolve(rollbacksDir, '202612290003_rollback.sql'),
    'utf8',
  )
  const launchQuotaSql = readFileSync(
    resolve(migrationsDir, '202612290005_launch_quotas_and_catalog_cleanup.sql'),
    'utf8',
  )
  const launchQuotaRollbackSql = readFileSync(
    resolve(rollbacksDir, '202612290005_rollback.sql'),
    'utf8',
  )
  const courseStatsSql = readFileSync(
    resolve(migrationsDir, '202612290007_platform_ops_and_course_stats.sql'),
    'utf8',
  )
  const courseStatsRollbackSql = readFileSync(
    resolve(rollbacksDir, '202612290007_rollback.sql'),
    'utf8',
  )

  it('enables AND forces RLS on every application table', () => {
    const requiredTables = [
      'public.learner_profiles',
      'public.courses',
      'public.course_enrollments',
      'public.lesson_checkpoints',
      'public.mentor_threads',
      'public.activity_events',
      'public.audio_assets',
      'public.budget_config',
      'public.usage_ledger',
    ]
    for (const table of requiredTables) {
      expect(schemaSql).toContain(`alter table ${table} enable row level security;`)
      expect(schemaSql).toContain(`alter table ${table} force row level security;`)
    }
  })

  it('restricts atomic budget RPCs strictly away from anon/authenticated and exposes safe leaderboard RPC', () => {
    expect(schemaSql).toContain(
      'revoke all on function public.reserve_paid_budget(uuid, text, text, numeric, text) from public, anon, authenticated;',
    )
    expect(schemaSql).toContain(
      'revoke all on function public.settle_paid_budget(uuid, text, numeric, integer, integer, integer, integer, numeric) from public, anon, authenticated;',
    )
    expect(schemaSql).toContain(
      'grant execute on function public.get_leaderboard(integer) to anon, authenticated;',
    )
    expect(schemaSql).toContain('where p.show_on_leaderboard = true')
  })

  it('provides a complete rollback script, covering indexes, and idempotent curated course seed SQL', () => {
    expect(rollbackSql).toContain('drop table if exists public.courses;')
    expect(rollbackSql).toContain('drop function if exists public.get_leaderboard(integer);')
    for (const idx of [
      'idx_profiles_leaderboard',
      'idx_courses_public_owner',
      'idx_enrollments_course_id',
      'idx_checkpoints_completed_owner',
      'idx_activity_type_created',
      'idx_audio_owner',
      'idx_usage_active_spend',
    ]) {
      expect(schemaSql).toContain(idx)
    }
    expect(seedSql).toContain("'quadratic-equations-en'")
    expect(seedSql).toContain("'compound-interest-hi'")
    expect(seedSql).toContain('on conflict (slug) do nothing;')
    expect(immutabilitySql).toContain('trg_courses_publish_immutability')
    expect(immutabilitySql).toContain("Published courses cannot be reverted to private")
    expect(immutabilitySql).toContain("RATE_LIMITED")
    expect(immutabilityRollbackSql).toContain('drop trigger if exists trg_courses_publish_immutability')
    expect(launchQuotaSql).toContain("slug = 'compound-interest-hi'")
    expect(launchQuotaSql).toContain('reviewed = false')
    expect(launchQuotaSql).toContain('daily_user_cap_inr = 15.0000')
    expect(launchQuotaRollbackSql).toContain('daily_user_cap_inr = 5.0000')
    expect(courseStatsSql).toContain('create or replace view public.platform_token_usage_daily')
    expect(courseStatsSql).toContain('revoke all on public.platform_token_usage_daily from public, anon, authenticated;')
    expect(courseStatsSql).toContain('create or replace function public.get_course_stats')
    expect(courseStatsRollbackSql).toContain('drop function if exists public.get_course_stats')
  })
})

describe('Phase 1 burst rate limiter, cost calculator, and false-positive fixes', () => {
  it('enforces sliding-window burst limits and recovers cleanly after window elapses', () => {
    const key = `test-burst-${Date.now()}`
    const rule = { maxRequests: 3, windowMs: 1000 }
    expect(checkSlidingWindowRateLimit(key, rule, 1000).ok).toBe(true)
    expect(checkSlidingWindowRateLimit(key, rule, 1100).ok).toBe(true)
    expect(checkSlidingWindowRateLimit(key, rule, 1200).ok).toBe(true)
    const blocked = checkSlidingWindowRateLimit(key, rule, 1300)
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1)
    expect(checkSlidingWindowRateLimit(key, rule, 2100).ok).toBe(true)
  })

  it('computes canonical Sarvam marginal INR across chat, TTS, and STT', () => {
    expect(
      computeSarvamOperationInr('mentor_turn', {
        inputTokens: 1000,
        cachedInputTokens: 500,
        outputTokens: 500,
      }),
    ).toBeCloseTo((500 * 20 + 500 * 5 + 500 * 60) / 1_000_000, 6)
    expect(computeSarvamOperationInr('speech_synthesize', { characters: 500 })).toBeCloseTo(1.0, 4)
    expect(computeSarvamOperationInr('speech_transcribe', { audioSeconds: 60 })).toBeCloseTo(0.49, 4)
  })

  it('fixes false positives in invalidMath and hasBrokenUnit while still catching real errors', () => {
    expect(invalidMath('10 / 3 = 3.33')).toBe(false)
    expect(invalidMath('50 / 3.6 = 13.89')).toBe(false)
    expect(invalidMath('2^3 + 1 = 9')).toBe(false)
    expect(invalidMath('10% of 500 + 20 = 70')).toBe(false)
    expect(invalidMath('2 × 4 = 9')).toBe(true)
    expect(invalidMath('10 / 3 = 4')).toBe(true)

    expect(hasBrokenUnit('Ratio m/n and mileage 18 km/L')).toBe(false)
    expect(hasBrokenUnit('Speed is 5 m/s and 60 km/h')).toBe(false)
    expect(hasBrokenUnit('Speed is 5 m/u')).toBe(true)
  })
})

describe('DB helpers, IST rollover, and visibility validation', () => {
  it('blocks users from self-promoting courses to curated visibility', () => {
    const badCreate = SaveCourseInputSchema.safeParse({
      goal: 'Learn TCP',
      locale: 'en',
      visibility: 'curated',
      outline: [
        {
          id: 's1',
          title: 'Intro',
          estimatedMinutes: 3,
          exerciseType: 'concept_check',
          skippable: false,
          skipped: false,
          expanded: false,
        },
      ],
    })
    expect(badCreate.success).toBe(false)

    const badPatch = PatchCourseInputSchema.safeParse({ visibility: 'curated' })
    expect(badPatch.success).toBe(false)

    const goodPatch = PatchCourseInputSchema.safeParse({ visibility: 'public' })
    expect(goodPatch.success).toBe(true)
  })

  it('bounds mentor threads to at most 30 messages', () => {
    const messages = Array.from({ length: 31 }, (_, i) => ({
      id: `m-${i}`,
      caption: `Reply ${i}`,
    }))
    const tooMany = SaveMentorThreadInputSchema.safeParse({
      surface: 'lesson',
      refId: 'lb-health',
      messages,
    })
    expect(tooMany.success).toBe(false)
  })

  it('computes IST calendar dates and next midnight IST (18:30 UTC) accurately', () => {
    // 2026-12-29T10:00:00Z is 2026-12-29 15:30 IST -> next midnight IST is 2026-12-29T18:30:00.000Z
    const sample = new Date('2026-12-29T10:00:00.000Z')
    expect(currentIstDateString(sample)).toBe('2026-12-29')
    expect(nextMidnightIstIso(sample)).toBe('2026-12-29T18:30:00.000Z')

    // 2026-12-29T19:00:00Z is 2026-12-30 00:30 IST -> next midnight IST is 2026-12-30T18:30:00.000Z
    const afterMidnightIst = new Date('2026-12-29T19:00:00.000Z')
    expect(currentIstDateString(afterMidnightIst)).toBe('2026-12-30')
    expect(nextMidnightIstIso(afterMidnightIst)).toBe('2026-12-30T18:30:00.000Z')
  })

  it('detects pre-migration missing schema errors cleanly', () => {
    expect(isMissingSchemaError({ code: '42P01' })).toBe(true)
    expect(isMissingSchemaError({ code: 'PGRST205' })).toBe(true)
    expect(isMissingSchemaError({ message: 'Could not find the table public.courses' })).toBe(true)
    expect(isMissingSchemaError({ code: '23505', message: 'duplicate key' })).toBe(false)
  })

  it('loads bundled curated courses as offline/pre-migration fallback', () => {
    const bundled = getBundledCuratedCourses()
    expect(bundled.length).toBeGreaterThanOrEqual(6)
    const slugs = bundled.map(c => c.slug)
    expect(slugs).toContain('quadratic-equations-en')
    expect(slugs).toContain('chemical-reactions-balancing-hi')
    expect(slugs).toContain('binary-search-recursion-hinglish')
    expect(slugs).toContain('dns-tls-cdn-en')
    expect(bundled.every(c => c.visibility === 'curated')).toBe(true)
  })
})

describe('Private DB API routes fail closed (401) for unauthenticated guests', () => {
  it('denies guest access to checkpoints, saved courses, threads, usage, and profile', async () => {
    const r1 = await getCheckpoint(new Request('http://localhost/api/progress/checkpoints/lb-health'), {
      params: Promise.resolve({ lessonId: 'lb-health' }),
    })
    expect(r1.status).toBe(401)

    const r2 = await putCheckpoint(
      new Request('http://localhost/api/progress/checkpoints/lb-health', {
        method: 'PUT',
        body: '{}',
      }),
      { params: Promise.resolve({ lessonId: 'lb-health' }) },
    )
    expect(r2.status).toBe(401)

    const r3 = await getSavedCourses()
    expect(r3.status).toBe(401)

    const r4 = await postSavedCourse(
      new Request('http://localhost/api/courses/saved', { method: 'POST', body: '{}' }),
    )
    expect(r4.status).toBe(401)

    const r5 = await patchSavedCourse(
      new Request('http://localhost/api/courses/saved/00000000-0000-0000-0000-000000000001', {
        method: 'PATCH',
        body: '{}',
      }),
      { params: Promise.resolve({ courseId: '00000000-0000-0000-0000-000000000001' }) },
    )
    expect(r5.status).toBe(401)

    const r6 = await getMentorThreadRoute(
      new Request('http://localhost/api/mentor/threads?surface=lesson&refId=lb-health'),
    )
    expect(r6.status).toBe(401)

    const r7 = await putMentorThreadRoute(
      new Request('http://localhost/api/mentor/threads', { method: 'PUT', body: '{}' }),
    )
    expect(r7.status).toBe(401)

    const r8 = await getUsageSummaryRoute()
    expect(r8.status).toBe(401)

    const r9 = await getProfileRoute()
    expect(r9.status).toBe(401)

    const r10 = await patchProfileRoute(
      new Request('http://localhost/api/profile', { method: 'PATCH', body: '{}' }),
    )
    expect(r10.status).toBe(401)
  })

  it('serves public community courses and public leaderboard safely without auth', async () => {
    const communityRes = await getCommunityCourses()
    expect(communityRes.status).toBe(200)
    const communityJson = (await communityRes.json()) as { ok: boolean; courses: unknown[] }
    expect(communityJson.ok).toBe(true)
    expect(communityJson.courses.length).toBeGreaterThanOrEqual(2)

    const boardRes = await getLeaderboardRoute(new Request('http://localhost/api/leaderboard'))
    expect(boardRes.status).toBe(200)
    const boardJson = (await boardRes.json()) as { ok: boolean; entries: unknown[] }
    expect(boardJson.ok).toBe(true)
    expect(Array.isArray(boardJson.entries)).toBe(true)
  })
})
