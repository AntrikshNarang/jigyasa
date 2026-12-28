import Link from 'next/link'
import { cookies } from 'next/headers'
import { DEV_LEARNER_COOKIE, plannerMode, plannerSession } from '../../../server/planner/access'
import { PlannerPage } from '../../../ui/planner/PlannerPage'
import { content } from '../../../ui/shell/content'

export const metadata = { title: 'Plan your learning · Jigyasa' }

const NOTICE = {
  'course-json': 'Development data. Topic samples use no credits.',
  live: 'Development preview. New plans, sections and AI voice use real Sarvam credits.',
  closed: null,
}

export default async function Page() {
  const mode = plannerMode()
  const session = plannerSession((await cookies()).has(DEV_LEARNER_COOKIE))
  const { courses } = await content.getCatalogue()
  return <>
    {NOTICE[mode] && <p className="bg-surface-selected px-5 py-2 text-center text-sm">
      {NOTICE[mode]} <Link href="/courses/plan/lessons" className="font-semibold underline">Review lessons</Link>
    </p>}
    <PlannerPage courses={courses} session={session} offline={mode === 'course-json'}
      aiVoice={session.status === 'authenticated' && mode !== 'course-json'}
      draftLessons={process.env.NODE_ENV === 'development'} />
  </>
}
