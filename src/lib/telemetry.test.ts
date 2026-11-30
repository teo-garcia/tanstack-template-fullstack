import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { handleRequest, routePattern } from './telemetry'

afterEach(() => vi.unstubAllEnvs())

describe('server telemetry', () => {
  it('uses a route pattern instead of an id or query', () => {
    const root = createRootRoute()
    const task = createRoute({ getParentRoute: () => root, path: '/tasks/$id' })
    const router = createRouter({ routeTree: root.addChildren([task]) })
    expect(routePattern('/tasks/123', router)).toBe('/tasks/:id')
    expect(routePattern('/missing/123', router)).toBe('unmatched')
  })

  it('labels served assets by prefix and leaves missing assets unmatched', async () => {
    await handleRequest(
      new Request('http://localhost/assets/app-123.js'),
      async () => new Response('asset')
    )
    await handleRequest(
      new Request('http://localhost/assets/missing.js'),
      async () => new Response('not found', { status: 404 })
    )
    await handleRequest(
      new Request('http://localhost/favicon.ico'),
      async () => new Response('icon')
    )
    const metrics = await handleRequest(
      new Request('http://localhost/api/metrics'),
      async () => new Response()
    )
    const body = await metrics.text()
    expect(body).toContain(
      'http_requests_total{method="GET",route="/assets/*",status="200"}'
    )
    expect(body).toContain(
      'http_requests_total{method="GET",route="unmatched",status="404"}'
    )
    expect(body).toContain(
      'http_requests_total{method="GET",route="/*",status="200"}'
    )
    expect(body).not.toContain('app-123.js')
  })

  it('returns 404 for disabled metrics', async () => {
    vi.stubEnv('METRICS_ENABLED', 'false')
    const response = await handleRequest(
      new Request('http://localhost/api/metrics'),
      async () => new Response()
    )
    expect(response.status).toBe(404)
  })

  it('echoes valid request ids and generates ids for invalid or missing values', async () => {
    for (const id of ['probe-1', 'invalid id', '']) {
      const response = await handleRequest(
        new Request('http://localhost/api/health', {
          headers: id ? { 'x-request-id': id } : {},
        }),
        async () => new Response()
      )
      const result = response.headers.get('x-request-id')
      if (id === 'probe-1') expect(result).toBe(id)
      else
        expect(result).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
        )
    }
  })
})
