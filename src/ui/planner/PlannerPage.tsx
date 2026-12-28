'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AuthSession } from '../../learning/contracts/auth'
import type { Course } from '../../learning/contracts/course'
import { APP_ROUTES } from '../../learning/contracts/registry'
import type {
  CourseEnrollmentProgress,
  StoredCourseDetail,
  StoredCourseSummary,
  StoredEnrollmentWithCourse,
} from '../../server/db/courses'
import { SignInGate } from '../auth/SignInGate'
import { CoursePlanner } from './CoursePlanner'
import { readGoal } from './storage'

export interface InitialCloudCourseProp {
  course: StoredCourseDetail
  enrollmentProgress: Record<string, CourseEnrollmentProgress>
  isOwner: boolean
}

/** Connects the planner to navigation and #10 Sign-In-at-Intent OAuth modal. */
export function PlannerPage({
  courses,
  session,
  offline,
  signInAvailable = false,
  aiVoice,
  initialCloudCourse = null,
  communityCourses = [],
  savedEnrollments = [],
}: {
  courses: Course[]
  session: AuthSession
  offline: boolean
  signInAvailable?: boolean
  aiVoice: boolean
  initialCloudCourse?: InitialCloudCourseProp | null
  communityCourses?: StoredCourseSummary[]
  savedEnrollments?: StoredEnrollmentWithCourse[]
}) {
  const router = useRouter()
  const [gateOpen, setGateOpen] = useState(false)
  const [draftPreview, setDraftPreview] = useState<string | undefined>(undefined)

  return (
    <>
      <CoursePlanner
        reviewedCourses={courses}
        defaultLocale="en"
        session={session}
        offline={offline}
        signInAvailable={signInAvailable}
        aiVoice={aiVoice}
        initialCloudCourse={initialCloudCourse}
        communityCourses={communityCourses}
        savedEnrollments={savedEnrollments}
        onOpenReviewedCourse={(_, lessonId) => router.push(APP_ROUTES.lesson(lessonId))}
        onRequireAuth={() => {
          if (!signInAvailable) {
            router.push(APP_ROUTES.home)
            return
          }
          setDraftPreview(readGoal()?.goal || undefined)
          setGateOpen(true)
        }}
      />
      <SignInGate
        open={gateOpen}
        reason="Sign in with Google to generate a personalized multi-module learning plan and ask the inline AI Tutor."
        returnTo="/courses/plan"
        unsentDraftPreview={draftPreview}
        onCancel={() => setGateOpen(false)}
        onContinueFree={() => setGateOpen(false)}
      />
    </>
  )
}
