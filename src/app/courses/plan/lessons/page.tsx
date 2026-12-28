import { notFound } from 'next/navigation'
import { LessonReview } from '../../../../ui/planner/LessonReview'

export const metadata = { title: 'Review lessons · Jigyasa' }

/** Development only. Shows every handwritten visual lesson for checking. */
export default function Page() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <LessonReview />
}
