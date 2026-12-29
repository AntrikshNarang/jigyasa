import { z } from 'zod'
import { ShortIdSchema } from '../../../../learning/contracts/common.ts'
import { CourseLanguageSchema, ExpandedSectionSchema } from '../../../../learning/contracts/course.ts'
import { resolveApiRequestPolicy } from '../../../../server/auth/supabase.ts'
import {
  getCachedOutlineTranslation,
  getCachedSectionTranslation,
  saveOutlineTranslation,
  saveSectionTranslation,
} from '../../../../server/db/translations.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'
import { withPaidGate } from '../../../../server/policy/gateway.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'
import {
  applySectionTranslationOverlay,
  translateOutlineWithSarvam,
  translateSectionWithSarvam,
} from '../../../../server/sarvam/translate-course.ts'
import { createSarvamTransport } from '../../../../server/sarvam/transport.ts'

export const runtime = 'nodejs'

const TranslateOutlineReqSchema = z.strictObject({
  scope: z.literal('outline'),
  courseId: ShortIdSchema.optional(),
  title: z.string().trim().min(1).max(240),
  goal: z.string().trim().min(1).max(700),
  outline: z
    .array(z.strictObject({ id: ShortIdSchema, title: z.string().trim().min(1).max(200) }))
    .min(1)
    .max(8),
  sourceLanguage: CourseLanguageSchema.optional(),
  targetLanguage: CourseLanguageSchema,
  idempotencyKey: ShortIdSchema,
})

const TranslateSectionReqSchema = z.strictObject({
  scope: z.literal('section'),
  courseId: ShortIdSchema.optional(),
  section: ExpandedSectionSchema,
  sourceLanguage: CourseLanguageSchema.optional(),
  targetLanguage: CourseLanguageSchema,
  idempotencyKey: ShortIdSchema,
})

const TranslateRequestSchema = z.discriminatedUnion('scope', [
  TranslateOutlineReqSchema,
  TranslateSectionReqSchema,
])

const sharedTransport = createSarvamTransport()

export async function POST(request: Request): Promise<Response> {
  const started = Date.now()
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json(
      { ok: false, code: 'UNAVAILABLE' },
      { status: 400, headers: { 'cache-control': 'private, no-store' } },
    )
  }

  const parsed = TranslateRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json(
      { ok: false, code: 'UNAVAILABLE' },
      { status: 400, headers: { 'cache-control': 'private, no-store' } },
    )
  }

  const req = parsed.data
  const { policy, session, hasAuthCookie } = await resolveApiRequestPolicy()
  const burst = enforceApiBurstLimit(request, 'courses:translate', RATE_LIMIT_TIERS.paidAi, session)
  if (!burst.ok) {
    return rateLimitedResponse(burst.retryAfterSec)
  }

  try {
    if (req.scope === 'outline') {
      const gate = await withPaidGate(
        {
          operation: 'course_translate',
          idempotencyKey: req.idempotencyKey,
          estimatedMaxInr: 0.08,
          publicCacheLookup: req.courseId
            ? async () => {
                const hit = await getCachedOutlineTranslation(req.courseId!, req.targetLanguage)
                return hit?.overlay ?? null
              }
            : undefined,
          execute: async ({ userId }) => {
            const { overlay, usage } = await translateOutlineWithSarvam(sharedTransport, {
              title: req.title,
              goal: req.goal,
              outline: req.outline,
              ...(req.sourceLanguage ? { sourceLanguage: req.sourceLanguage } : {}),
              targetLanguage: req.targetLanguage,
            })
            if (!overlay) throw new Error('TRANSLATION_INTEGRITY_FAILED')
            if (req.courseId) {
              await saveOutlineTranslation({
                courseIdOrSlug: req.courseId,
                targetLanguage: req.targetLanguage,
                overlay,
                createdByUserId: userId,
              })
            }
            return { result: overlay, usage }
          },
        },
        policy,
      )

      if (!gate.ok) {
        const status =
          gate.code === 'AUTH_REQUIRED' || gate.code === 'SESSION_EXPIRED'
            ? 401
            : gate.code === 'QUOTA_EXCEEDED' || gate.code === 'RATE_LIMITED'
              ? 429
              : 503
        logApiRequest({
          route: '/api/courses/translate',
          session,
          hasAuthCookie,
          statusCode: status,
          outcomeCode: gate.code,
          ms: Date.now() - started,
        })
        return Response.json(
          { ok: false, code: gate.code },
          { status, headers: { 'cache-control': 'private, no-store' } },
        )
      }

      logApiRequest({
        route: '/api/courses/translate',
        session,
        hasAuthCookie,
        statusCode: 200,
        outcomeCode: 'ok',
        cacheHit: gate.cacheHit,
        paidCalls: gate.paidCalls,
        ms: Date.now() - started,
      })
      return Response.json(
        {
          ok: true,
          scope: 'outline',
          targetLanguage: req.targetLanguage,
          cacheHit: gate.cacheHit,
          paidCalls: gate.paidCalls,
          translation: gate.data,
        },
        { status: 200, headers: { 'cache-control': 'private, no-store' } },
      )
    }

    // Lazy inner section translation
    const gate = await withPaidGate(
      {
        operation: 'section_translate',
        idempotencyKey: req.idempotencyKey,
        estimatedMaxInr: 0.14,
        publicCacheLookup: req.courseId
          ? async () => {
              const hit = await getCachedSectionTranslation(
                req.courseId!,
                req.section.objectiveId,
                req.targetLanguage,
              )
              return hit ? applySectionTranslationOverlay(req.section, hit.overlay) : null
            }
          : undefined,
        execute: async ({ userId }) => {
          const { overlay, usage } = await translateSectionWithSarvam(sharedTransport, {
            section: req.section,
            ...(req.sourceLanguage ? { sourceLanguage: req.sourceLanguage } : {}),
            targetLanguage: req.targetLanguage,
          })
          if (!overlay) throw new Error('TRANSLATION_INTEGRITY_FAILED')
          if (req.courseId) {
            await saveSectionTranslation({
              courseIdOrSlug: req.courseId,
              sectionId: req.section.objectiveId,
              targetLanguage: req.targetLanguage,
              overlay,
              createdByUserId: userId,
            })
          }
          return {
            result: applySectionTranslationOverlay(req.section, overlay),
            usage,
          }
        },
      },
      policy,
    )

    if (!gate.ok) {
      const status =
        gate.code === 'AUTH_REQUIRED' || gate.code === 'SESSION_EXPIRED'
          ? 401
          : gate.code === 'QUOTA_EXCEEDED' || gate.code === 'RATE_LIMITED'
            ? 429
            : 503
      logApiRequest({
        route: '/api/courses/translate',
        session,
        hasAuthCookie,
        statusCode: status,
        outcomeCode: gate.code,
        ms: Date.now() - started,
      })
      return Response.json(
        { ok: false, code: gate.code },
        { status, headers: { 'cache-control': 'private, no-store' } },
      )
    }

    logApiRequest({
      route: '/api/courses/translate',
      session,
      hasAuthCookie,
      statusCode: 200,
      outcomeCode: 'ok',
      cacheHit: gate.cacheHit,
      paidCalls: gate.paidCalls,
      ms: Date.now() - started,
    })
    return Response.json(
      {
        ok: true,
        scope: 'section',
        targetLanguage: req.targetLanguage,
        cacheHit: gate.cacheHit,
        paidCalls: gate.paidCalls,
        section: gate.data,
      },
      { status: 200, headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (err) {
    const code =
      err instanceof Error && err.message === 'TRANSLATION_INTEGRITY_FAILED'
        ? 'TRANSLATION_INTEGRITY_FAILED'
        : 'UNAVAILABLE'
    logApiRequest({
      route: '/api/courses/translate',
      session,
      hasAuthCookie,
      statusCode: code === 'TRANSLATION_INTEGRITY_FAILED' ? 422 : 503,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return Response.json(
      { ok: false, code },
      {
        status: code === 'TRANSLATION_INTEGRITY_FAILED' ? 422 : 503,
        headers: { 'cache-control': 'private, no-store' },
      },
    )
  }
}
