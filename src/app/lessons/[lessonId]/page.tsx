import { LessonWorkspace } from '../../../ui/player/LessonWorkspace'
import { content } from '../../../ui/shell/content'
import { Unavailable } from '../../../ui/shell/Entry'

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  let slug: string
  try {
    slug = decodeURIComponent((await params).lessonId)
  } catch {
    return <Unavailable />
  }
  const { courses } = await content.getCatalogue()
  for (const course of courses) {
    const ref = course.lessons.find(
      (item) => slug === item.lessonId || slug === item.lessonId + '@' + item.revision,
    )
    if (!ref) continue
    const lesson = await content.getLesson(ref.lessonId, ref.revision)
    if (lesson?.courseId === course.id) {
      return <LessonWorkspace key={slug} lesson={lesson} courseRevision={course.revision} />
    }
  }
  return <Unavailable />
}
