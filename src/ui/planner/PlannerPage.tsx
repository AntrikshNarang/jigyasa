'use client'

import { useRouter } from 'next/navigation'
import type { AuthSession } from '../../learning/contracts/auth'
import type { Course } from '../../learning/contracts/course'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { CoursePlanner } from './CoursePlanner'

/** Connects the planner to navigation. #10 supplies the real session and sign-in here. */
export function PlannerPage({ courses, session, offline, aiVoice, draftLessons }: {
  courses: Course[], session: AuthSession, offline: boolean, aiVoice: boolean, draftLessons: boolean
}) {
  const router = useRouter()
  return <CoursePlanner reviewedCourses={courses} defaultLocale="en" session={session} offline={offline} aiVoice={aiVoice} draftLessons={draftLessons}
    onOpenReviewedCourse={(_, lessonId) => router.push(APP_ROUTES.lesson(lessonId))}
    onRequireAuth={() => router.push(APP_ROUTES.home)} />
}
