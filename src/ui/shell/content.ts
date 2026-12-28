import data from '../../content/catalogue.json'
import lesson from '../../content/lessons/lb-health.json'
import { BilingualLessonSchema } from '../../learning/contracts/lesson'
import { CatalogueSchema } from '../../learning/contracts/course'
import { createStaticContentRepository } from '../../learning/contracts/repository'
import { validateLessonSemantic } from '../../learning/validator'

const catalogue = CatalogueSchema.parse(data)
export const content = createStaticContentRepository({
  catalogue: { ...catalogue, courses: catalogue.courses.filter(course => course.status === 'published') },
  lessons: validateLessonSemantic(lesson).valid ? [BilingualLessonSchema.parse(lesson)] : [],
  glossaries: [],
})
