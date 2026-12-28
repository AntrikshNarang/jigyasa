import { PlanCourseRequestSchema } from '../../../../learning/contracts/course'
import { plannerRoute } from '../../../../server/planner/http'

export const POST = plannerRoute(PlanCourseRequestSchema, (service, request, options) => service.plan(request, options))
