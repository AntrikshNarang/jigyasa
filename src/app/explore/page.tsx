import { getServerAuthSession } from '../../server/auth/supabase'
import { listPublicCourses, listUserCoursesAndEnrollments } from '../../server/db/courses'
import { isContentLanguage } from '../../learning/contracts/languages'
import { content } from '../../ui/shell/content'
import { ExploreCatalog } from '../../ui/explore/ExploreCatalog'

export const metadata = {
  title: 'Explore courses & simulations · Jigyasa',
  description: 'Browse free interactive guided lessons, curated courses, community-published courses, and visual simulations across 12 Indian languages and English.',
}

export const dynamic = 'force-dynamic'

export default async function ExplorePage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string; kind?: string; q?: string }>
}) {
  const params = searchParams ? await searchParams : {}
  const initialLang = isContentLanguage(params.lang) ? params.lang : 'all'
  const initialKind =
    params.kind === 'guided' || params.kind === 'curated' || params.kind === 'community'
      ? params.kind
      : 'all'
  const initialQuery = typeof params.q === 'string' ? params.q.slice(0, 120) : ''

  const [session, catalogue, publicCoursesRes] = await Promise.all([
    getServerAuthSession(),
    content.getCatalogue(),
    listPublicCourses(40),
  ])

  const enrollmentsRes =
    session.status === 'authenticated'
      ? await listUserCoursesAndEnrollments(session)
      : { enrollments: [], createdCourses: [], dbReady: false }

  return (
    <ExploreCatalog
      reviewedCourses={catalogue.courses}
      publicCourses={publicCoursesRes.courses}
      inProgressEnrollments={enrollmentsRes.enrollments.filter(e => e.status !== 'completed').slice(0, 3)}
      initialLang={initialLang}
      initialKind={initialKind}
      initialQuery={initialQuery}
    />
  )
}
