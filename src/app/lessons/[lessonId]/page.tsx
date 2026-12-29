import { isSupabaseConfigured } from '../../../server/auth/config'
import { cookies } from 'next/headers'
import { getGuidedSkillLesson } from '../../../learning/guided-skills'
import { resolveEffectivePageSession } from '../../../server/auth/supabase'
import { DEV_LEARNER_COOKIE, plannerSession } from '../../../server/planner/access'
import { GuidedSkillWorkspace } from '../../../ui/player/GuidedSkillWorkspace'
import { LessonWorkspace } from '../../../ui/player/LessonWorkspace'
import { content } from '../../../ui/shell/content'
import { Breadcrumbs, Unavailable } from '../../../ui/shell/Entry'

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  let slug: string
  try {
    slug = decodeURIComponent((await params).lessonId)
  } catch {
    return <Unavailable />
  }
  const { courses } = await content.getCatalogue()
  const realSession = await resolveEffectivePageSession()
  // Development only: shows signed-in screens for browser tests without opening the paid routes.
  const showSignedIn = process.env.NODE_ENV === 'development' && realSession.status === 'guest' &&
    (await cookies()).has(DEV_LEARNER_COOKIE)
  const session = showSignedIn ? plannerSession(true) : realSession
  const signInAvailable = isSupabaseConfigured()
  for (const course of courses) {
    const ref = course.lessons.find(
      (item) => slug === item.lessonId || slug === item.lessonId + '@' + item.revision,
    )
    if (!ref) continue
    const lesson = await content.getLesson(ref.lessonId, ref.revision)
    if (lesson?.courseId === course.id) {
      return (
        <>
          <Breadcrumbs course={course} lesson={ref.title.en} />
          <LessonWorkspace
            key={slug}
            lesson={lesson}
            courseRevision={course.revision}
            session={session}
            signInAvailable={signInAvailable}
          />
        </>
      )
    }
    const skillLesson = getGuidedSkillLesson(ref.lessonId)
    if (skillLesson && skillLesson.courseId === course.id && skillLesson.revision === ref.revision) {
      return (
        <>
          <Breadcrumbs course={course} lesson={ref.title.en} />
          <GuidedSkillWorkspace
            key={slug}
            lesson={skillLesson}
            session={session}
            signInAvailable={signInAvailable}
          />
        </>
      )
    }
  }
  return <Unavailable />
}
