import { ExpandSectionRequestSchema } from '../../../../learning/contracts/course'
import { plannerRoute } from '../../../../server/planner/http'

export const POST = plannerRoute(ExpandSectionRequestSchema, (service, request, options) => service.expand(request, options))
