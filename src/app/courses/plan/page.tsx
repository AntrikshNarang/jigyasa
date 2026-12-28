import Link from 'next/link'
import { cookies } from 'next/headers'
import { isSupabaseConfigured } from '../../../server/auth/config'
import { getServerAuthSession } from '../../../server/auth/supabase'
import {
  getCourseWithEnrollment,
  listPublicCourses,
  listUserCoursesAndEnrollments,
} from '../../../server/db/courses'
import { DEV_LEARNER_COOKIE, plannerMode, plannerSession } from '../../../server/planner/access'
import { PlannerPage } from '../../../ui/planner/PlannerPage'
import { content } from '../../../ui/shell/content'

export const metadata = { title: 'Plan your learning · Jigyasa' }

const NOTICE = {
  'course-json': 'Development data. Topic samples use no credits.',
  live: 'Development preview. New plans, sections and AI voice use real Sarvam credits.',
  closed: null,
}

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ courseId?: string }>
}) {
  const mode = plannerMode()
  const resolvedParams = searchParams ? await searchParams : {}
  const requestedCourseId =
    typeof resolvedParams.courseId === 'string' && resolvedParams.courseId.trim()
      ? resolvedParams.courseId.trim()
      : null

  const realSession = await getServerAuthSession()
  const session =
    realSession.status !== 'guest'
      ? realSession
      : plannerSession((await cookies()).has(DEV_LEARNER_COOKIE))
  const signInAvailable = isSupabaseConfigured()

  const [{ courses }, publicCoursesRes, userCoursesRes, requestedCourseRes] = await Promise.all([
    content.getCatalogue(),
    listPublicCourses(12),
    realSession.status === 'authenticated'
      ? listUserCoursesAndEnrollments(realSession)
      : Promise.resolve({ enrollments: [], createdCourses: [], dbReady: false }),
    requestedCourseId
      ? getCourseWithEnrollment(requestedCourseId, realSession)
      : Promise.resolve(null),
  ])

  const initialCloudCourse =
    requestedCourseRes?.course
      ? {
          course: requestedCourseRes.course,
          enrollmentProgress: requestedCourseRes.enrollment?.progress ?? {},
          isOwner: requestedCourseRes.isOwner,
        }
      : null

  const isRealAuthenticated = realSession.status === 'authenticated'
  const effectiveOffline = mode === 'course-json' && !isRealAuthenticated
  const bannerNotice = effectiveOffline ? NOTICE['course-json'] : mode === 'live' ? NOTICE.live : null

  return <>
    {bannerNotice && <p className="bg-surface-selected px-5 py-2 text-center text-sm">
      {bannerNotice} <Link href="/courses/plan/lessons" className="font-semibold underline">Review lessons</Link>
    </p>}
    <PlannerPage
      courses={courses}
      session={session}
      offline={effectiveOffline}
      signInAvailable={signInAvailable}
      aiVoice={session.status === 'authenticated' && !effectiveOffline}
      initialCloudCourse={initialCloudCourse}
      communityCourses={publicCoursesRes.courses}
      savedEnrollments={userCoursesRes.enrollments}
    />
  </>
}
