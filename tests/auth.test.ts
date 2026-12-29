import { describe, expect, test } from 'vitest'
import { AuthSessionSchema } from '../src/learning/contracts/auth.ts'
import {
  getSupabasePublicConfig,
  isSupabaseConfigured,
  resolveRequestOrigin,
  safeReturnTo,
} from '../src/server/auth/config.ts'
import {
  createPaidDisabledPolicy,
  getServerAuthSession,
  hasSupabaseAuthCookie,
  isPaidFeaturesDisabled,
  mapSupabaseUserToSession,
} from '../src/server/auth/supabase.ts'
import { withPaidGate } from '../src/server/policy/gateway.ts'

describe('#10 Supabase OAuth config & open-redirect protection', () => {
  test('safeReturnTo allows safe relative app paths and blocks open redirects & auth loops', () => {
    expect(safeReturnTo('/lessons/lb-health')).toBe('/lessons/lb-health')
    expect(safeReturnTo('/courses/plan?intent=goal')).toBe('/courses/plan?intent=goal')
    expect(safeReturnTo('/lab?tab=sandbox#top')).toBe('/lab?tab=sandbox#top')

    // Open redirect & scheme attacks MUST fall back to '/'
    for (const attack of [
      '',
      '   ',
      'https://evil.com/phish',
      'http://evil.com',
      '//evil.com/steal',
      '///evil.com',
      '/\\evil.com',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '/lessons/lb-health\r\nSet-Cookie: evil=1',
      '/auth/signin?returnTo=/',
      '/auth/callback?code=abc',
      '/auth/signout',
    ]) {
      expect(safeReturnTo(attack)).toBe('/')
    }
  })

  test('getSupabasePublicConfig supports explicit URL or project ID and stays null when unconfigured', () => {
    expect(getSupabasePublicConfig({})).toBeNull()
    expect(isSupabaseConfigured({})).toBe(false)
    expect(
      getSupabasePublicConfig({
        NEXT_PUBLIC_SUPABASE_PROJECT_ID: 'jcqzukhfufsotpxphftj',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public-anon-demo-key',
      }),
    ).toEqual({
      url: 'https://jcqzukhfufsotpxphftj.supabase.co',
      anonKey: 'public-anon-demo-key',
    })
    expect(
      getSupabasePublicConfig({
        NEXT_PUBLIC_SUPABASE_URL: 'https://custom-ref.supabase.co/',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo',
      }),
    ).toEqual({
      url: 'https://custom-ref.supabase.co',
      anonKey: 'sb_publishable_demo',
    })
    // Rejects invalid/non-https URLs, allows localhost HTTP only outside production
    expect(
      getSupabasePublicConfig({
        NEXT_PUBLIC_SUPABASE_URL: 'http://insecure.local',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'key',
      }),
    ).toBeNull()
    expect(
      getSupabasePublicConfig({
        NODE_ENV: 'development',
        NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-anon-key',
      }),
    ).toEqual({
      url: 'http://127.0.0.1:54321',
      anonKey: 'local-anon-key',
    })
    expect(
      getSupabasePublicConfig({
        NODE_ENV: 'production',
        NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-anon-key',
      }),
    ).toBeNull()
  })

  test('resolveRequestOrigin honors trusted x-forwarded headers for Netlify / proxy deploys', () => {
    const req = new Request('http://127.0.0.1:3000/auth/signin', {
      headers: {
        'x-forwarded-host': 'jigyasa.netlify.app',
        'x-forwarded-proto': 'https',
      },
    })
    expect(resolveRequestOrigin(req)).toBe('https://jigyasa.netlify.app')
    expect(resolveRequestOrigin(new Request('http://localhost:3000/auth/signin'))).toBe(
      'http://localhost:3000',
    )
  })
})

describe('#10 Supabase session mapping & fail-closed offline behavior', () => {
  test('mapSupabaseUserToSession produces strict AuthSessionSchema for Google users and guest for null', () => {
    expect(mapSupabaseUserToSession(null)).toEqual({ status: 'guest' })
    expect(mapSupabaseUserToSession({ id: '' })).toEqual({ status: 'guest' })

    const full = mapSupabaseUserToSession({
      id: '9e87edb0-a6f0-4e9d-8cef-ff60b0b16a9c',
      email: 'learner@example.com',
      user_metadata: {
        full_name: 'Aarav Sharma',
        avatar_url: 'https://lh3.googleusercontent.com/a/example-avatar=s96-c',
      },
    })
    expect(AuthSessionSchema.parse(full)).toEqual({
      status: 'authenticated',
      userId: '9e87edb0-a6f0-4e9d-8cef-ff60b0b16a9c',
      displayName: 'Aarav Sharma',
      provider: 'google',
      avatarUrl: 'https://lh3.googleusercontent.com/a/example-avatar=s96-c',
    })

    // Non-HTTPS avatar URLs are stripped safely
    const insecureAvatar = mapSupabaseUserToSession({
      id: 'user-insecure',
      user_metadata: { name: 'Test User', picture: 'http://evil.local/x.png' },
    })
    expect(insecureAvatar).toEqual({
      status: 'authenticated',
      userId: 'user-insecure',
      displayName: 'Test User',
      provider: 'google',
    })

    const emailFallback = mapSupabaseUserToSession({
      id: 'user-abc',
      email: 'krisha@example.com',
      user_metadata: {},
    })
    expect(AuthSessionSchema.parse(emailFallback)).toEqual({
      status: 'authenticated',
      userId: 'user-abc',
      displayName: 'krisha',
      provider: 'google',
    })
  })

  test('hasSupabaseAuthCookie detects Supabase auth cookies and ignores unrelated cookies', () => {
    expect(hasSupabaseAuthCookie(['theme', 'jigyasa-dev-learner'])).toBe(false)
    expect(hasSupabaseAuthCookie(['sb-jcqzukhfufsotpxphftj-auth-token'])).toBe(true)
    expect(hasSupabaseAuthCookie(['sb-jcqzukhfufsotpxphftj-auth-token.0'])).toBe(true)
  })

  test('getServerAuthSession returns guest cleanly with zero network calls when Supabase is unconfigured', async () => {
    const session = await getServerAuthSession({})
    expect(session).toEqual({ status: 'guest' })
  })

  test('PAID_FEATURES_ENABLED=0 kill switch blocks paid execution immediately without touching provider', async () => {
    expect(isPaidFeaturesDisabled({})).toBe(false)
    expect(isPaidFeaturesDisabled({ PAID_FEATURES_ENABLED: '1' })).toBe(false)
    expect(isPaidFeaturesDisabled({ PAID_FEATURES_ENABLED: '0' })).toBe(true)
    expect(isPaidFeaturesDisabled({ PAID_FEATURES_ENABLED: 'false' })).toBe(true)
    expect(isPaidFeaturesDisabled({ PAID_FEATURES_ENABLED: 'OFF' })).toBe(true)

    let executed = false
    const policy = createPaidDisabledPolicy({
      status: 'authenticated',
      userId: 'user-123',
      displayName: 'Test Learner',
      provider: 'google',
    })
    const res = await withPaidGate(
      {
        operation: 'mentor_turn',
        idempotencyKey: 'kill-switch-check',
        estimatedMaxInr: 0.05,
        execute: async () => {
          executed = true
          return { result: 'should-not-run' }
        },
      },
      policy,
    )
    expect(executed).toBe(false)
    expect(res).toEqual({ ok: false, code: 'PAID_DISABLED', fallback: 'guided' })
  })
})
