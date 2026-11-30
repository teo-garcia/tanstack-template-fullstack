import { definePlugin } from 'nitro'

import { handleRequest } from './lib/telemetry'

export default definePlugin((app) => {
  const fetch = app.fetch
  app.fetch = (request) => handleRequest(request, () => fetch(request))
})
