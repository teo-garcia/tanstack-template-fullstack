import { createFileRoute } from '@tanstack/react-router'

import { forwardToBackend, segmentsFromRequest } from '~/lib/api/proxy'

// Runtime proxy to API_BASE_URL (see src/lib/api/proxy.ts). A static route such
// as /api/health outranks this splat, so it is never shadowed.
const handler = ({ request }: { request: Request }) =>
  forwardToBackend(request, segmentsFromRequest(request))

export const Route = createFileRoute('/api/v1/$')({
  server: {
    handlers: {
      GET: handler,
      POST: handler,
      PUT: handler,
      PATCH: handler,
      DELETE: handler,
    },
  },
})
