// Supabase public config resolution & strict same-origin returnTo validation (#10).
// Never reads or exposes service-role keys. Safe to import in proxy/middleware and server routes.

export type EnvMap = Record<string, string | undefined>

export interface SupabasePublicConfig {
  url: string
  anonKey: string
}

const PROJECT_ID_RE = /^[a-z0-9-]{4,64}$/i
const AUTH_LOOP_PREFIXES = ['/auth/signin', '/auth/callback', '/auth/signout']

/**
 * Resolves public Supabase URL + anon/publishable key from environment.
 * Supports either `NEXT_PUBLIC_SUPABASE_URL` or deriving from `NEXT_PUBLIC_SUPABASE_PROJECT_ID`,
 * and either `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
 * Returns `null` when unconfigured so offline tests & builds stay 100% secret-free.
 */
export function getSupabasePublicConfig(env?: EnvMap): SupabasePublicConfig | null {
  // Read literal process.env.NEXT_PUBLIC_* when env is omitted so Next.js / Netlify
  // can inline public Supabase config reliably even when Functions scope omits NEXT_PUBLIC vars.
  const explicitUrl = (env ? env.NEXT_PUBLIC_SUPABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL)
    ?.trim()
    .replace(/\/+$/, '')
  const projectId = (env ? env.NEXT_PUBLIC_SUPABASE_PROJECT_ID : process.env.NEXT_PUBLIC_SUPABASE_PROJECT_ID)?.trim()
  const nodeEnv = env ? env.NODE_ENV : process.env.NODE_ENV
  const isHttpsUrl = Boolean(explicitUrl && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(explicitUrl))
  const isLocalDevHttpUrl = Boolean(
    nodeEnv !== 'production' &&
      explicitUrl &&
      /^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i.test(explicitUrl),
  )
  const url =
    isHttpsUrl || isLocalDevHttpUrl
      ? explicitUrl!
      : projectId && PROJECT_ID_RE.test(projectId)
        ? `https://${projectId}.supabase.co`
        : ''

  const anonKey = (
    (env ? env.NEXT_PUBLIC_SUPABASE_ANON_KEY : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ??
    (env ? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ??
    ''
  ).trim()

  if (!url || !anonKey) return null
  return { url, anonKey }
}

export function isSupabaseConfigured(env?: EnvMap): boolean {
  return getSupabasePublicConfig(env) !== null
}

/**
 * Strict same-origin relative path validator to block open redirects on OAuth return.
 * Only permits relative paths starting with a single `/` (never `//`, `/\`, schemes, or auth loops).
 */
export function safeReturnTo(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/')) return fallback
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return fallback

  try {
    const parsed = new URL(trimmed, 'https://jigyasa.local')
    if (parsed.origin !== 'https://jigyasa.local') return fallback
    if (AUTH_LOOP_PREFIXES.some(prefix => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`))) {
      return fallback
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

/** Resolves the public origin for OAuth callback redirects (supports Netlify / reverse proxy headers). */
export function resolveRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  if (forwardedHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(forwardedHost)) {
    const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https'
    return `${proto}://${forwardedHost}`
  }
  return new URL(request.url).origin
}
