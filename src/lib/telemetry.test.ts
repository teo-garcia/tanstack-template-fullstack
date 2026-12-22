import { EventEmitter } from 'node:events'
import type { ServerResponse } from 'node:http'

import {
  type Span,
  SpanStatusCode,
  trace,
  type Tracer,
} from '@opentelemetry/api'
import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { NitroAppPlugin } from 'nitro/types'
import { afterEach, describe, expect, it, vi } from 'vitest'

import telemetryPlugin from '../telemetry-plugin'
import { logFailure, logger } from './logger'
import { handleRequest, routePattern } from './telemetry'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('server telemetry', () => {
  it.each([true, false])(
    'records one completion on Node close, writableFinished=%s',
    async (writableFinished) => {
      vi.stubEnv('NODE_ENV', 'production')
      const warning = vi.spyOn(logger, 'warn').mockImplementation(() => {})
      const info = vi.spyOn(logger, 'info').mockImplementation(() => {})
      const res = Object.assign(new EventEmitter(), {
        statusCode: 201,
        writableFinished,
      })
      const request = Object.assign(
        new Request(
          'http://localhost/api/v1/tasks/private-marker?hidden=private-marker',
          {
            method: 'POST',
            body: 'private-marker',
            headers: {
              'x-request-id': 'invalid id',
              authorization: 'private-marker',
            },
          }
        ),
        { runtime: { node: { res: res as unknown as ServerResponse } } }
      )
      const response = await handleRequest(
        request,
        () => new Response('private-marker', { status: 201 })
      )
      expect(warning).not.toHaveBeenCalled()
      expect(info).not.toHaveBeenCalled()
      if (writableFinished) res.emit('finish')
      res.emit('close')
      res.emit('close')
      const calls = [...warning.mock.calls, ...info.mock.calls]
      expect(calls).toHaveLength(1)
      expect(JSON.parse(String(calls[0]?.[0]))).toEqual({
        timestamp: expect.any(String),
        level: writableFinished ? 'info' : 'warn',
        msg: 'request',
        method: 'POST',
        route: '/api/v1/*',
        status: writableFinished ? 201 : 499,
        duration_ms: expect.any(Number),
        request_id: response.headers.get('x-request-id'),
      })
    }
  )

  it('keeps development output short and bounded', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    const log = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    await handleRequest(
      new Request(
        'http://localhost/api/v1/tasks/private-marker?q=private-marker',
        { headers: { 'x-request-id': 'probe' } }
      ),
      () => new Response(null, { status: 422 })
    )
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(
        /^warn request GET \/api\/v1\/\* 422 [0-9.]+ms id=probe$/
      )
    )
  })

  it('reports telemetry failures with a fixed category', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
    logFailure('telemetry_startup_failed')
    logFailure('telemetry_shutdown_failed')
    expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual(
      ['telemetry_startup_failed', 'telemetry_shutdown_failed'].map((msg) => ({
        timestamp: expect.any(String),
        level: 'error',
        msg,
      }))
    )
  })

  it('uses a route pattern instead of an id or query', () => {
    const root = createRootRoute()
    const task = createRoute({ getParentRoute: () => root, path: '/tasks/$id' })
    const router = createRouter({ routeTree: root.addChildren([task]) })
    expect(routePattern('/tasks/123', router)).toBe('/tasks/:id')
    expect(routePattern('/missing/123', router)).toBe('unmatched')
  })

  it('labels every /api/v1 request with one route and keeps health apart', () => {
    expect(routePattern('/api/v1/tasks')).toBe('/api/v1/*')
    expect(routePattern('/api/v1/tasks/12?x=1')).toBe('/api/v1/*')
    expect(routePattern('/api/health')).toBe('/api/health')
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

  it('keeps asset labels for 304 revalidations', async () => {
    for (const path of ['/assets/app-123.js', '/favicon.ico']) {
      await handleRequest(
        new Request(`http://localhost${path}`, {
          headers: { 'if-none-match': '"asset-etag"' },
        }),
        () => new Response(null, { status: 304 })
      )
    }
    const metrics = await handleRequest(
      new Request('http://localhost/api/metrics'),
      () => new Response()
    )
    const body = await metrics.text()
    expect(body).toContain(
      'http_requests_total{method="GET",route="/assets/*",status="304"}'
    )
    expect(body).toContain(
      'http_requests_total{method="GET",route="/*",status="304"}'
    )
    expect(body).not.toContain('route="redirect",status="304"')
  })

  it('handles route matching errors and malformed paths', async () => {
    const matcher = {
      getMatchedRoutes: () => {
        throw new Error('bad path')
      },
    }
    expect(routePattern('/tasks/%E0%A4%A', matcher as never)).toBe('unmatched')
    const response = await handleRequest(
      new Request('http://localhost/tasks/%E0%A4%A'),
      () => new Response('missing', { status: 404 })
    )
    expect(response.headers.get('x-request-id')).toBeTruthy()
  })

  it('answers malformed encoded paths without invoking the handler', async () => {
    const next = vi.fn(() => new Promise<Response>(() => {}))
    const response = await Promise.race([
      handleRequest(new Request('http://localhost/tasks/%E0%A4%A'), next),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
    ])
    expect(response).not.toBeNull()
    expect(response?.status).toBe(400)
    expect(response?.headers.get('x-request-id')).toBeTruthy()
    expect(next).not.toHaveBeenCalled()
    const metrics = await handleRequest(
      new Request('http://localhost/api/metrics'),
      () => new Response()
    )
    expect(await metrics.text()).toContain(
      'http_requests_total{method="GET",route="unmatched",status="400"}'
    )
  })

  it('labels redirects separately and keeps unknown successful paths unmatched', async () => {
    await handleRequest(
      new Request('http://localhost/redirect-me'),
      () => new Response(null, { status: 302 })
    )
    await handleRequest(
      new Request('http://localhost/dynamic-handler'),
      () => new Response('ok')
    )
    const response = await handleRequest(
      new Request('http://localhost/api/metrics'),
      () => new Response()
    )
    const body = await response.text()
    expect(body).toContain(
      'http_requests_total{method="GET",route="redirect",status="302"}'
    )
    expect(body).toContain(
      'http_requests_total{method="GET",route="unmatched",status="200"}'
    )
  })

  it('logs production requests and counts thrown errors as 500', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const error = new Error('failed')
    await expect(
      handleRequest(
        new Request('http://localhost/api/health', {
          headers: { 'x-request-id': 'test-id' },
        }),
        () => {
          throw error
        }
      )
    ).rejects.toBe(error)
    const entry = JSON.parse(String(log.mock.calls[0]?.[0]))
    expect(entry).toMatchObject({
      level: 'error',
      msg: 'request',
      method: 'GET',
      route: '/api/health',
      status: 500,
      request_id: 'test-id',
    })
    expect(log.mock.calls[0]?.[0]).not.toContain('failed')
    expect(entry.timestamp).toBeTruthy()
    expect(entry.duration_ms).toEqual(expect.any(Number))
    const metrics = await handleRequest(
      new Request('http://localhost/api/metrics'),
      () => new Response()
    )
    expect(await metrics.text()).toContain(
      'http_requests_total{method="GET",route="/api/health",status="500"}'
    )
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('marks returned and thrown server errors on spans', async () => {
    const span = {
      setStatus: vi.fn(),
      recordException: vi.fn(),
      setAttribute: vi.fn(),
      updateName: vi.fn(),
      end: vi.fn(),
      spanContext: () => ({
        traceId: '0'.repeat(32),
        spanId: '0'.repeat(16),
        traceFlags: 0,
      }),
    }
    const tracer = { startSpan: () => span as unknown as Span }
    vi.spyOn(trace, 'getTracer').mockReturnValue(tracer as unknown as Tracer)
    await handleRequest(
      new Request('http://localhost/api/health'),
      () => new Response('failed', { status: 500 })
    )
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR })
    const error = new Error('thrown')
    await expect(
      handleRequest(new Request('http://localhost/api/health'), () => {
        throw error
      })
    ).rejects.toBe(error)
    expect(span.recordException).toHaveBeenCalledWith('request_failed')
  })

  it('excludes scrapes from metrics, spans and logs and secures all scrape responses', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const log = vi.spyOn(logger, 'info').mockImplementation(() => {})
    const warning = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    const tracer = vi.spyOn(trace, 'getTracer')
    for (const method of ['GET', 'HEAD', 'POST']) {
      const response = await handleRequest(
        new Request('http://localhost/api/metrics', { method }),
        () => new Response()
      )
      expect(response.status).toBe(method === 'POST' ? 405 : 200)
      expect(response.headers.get('content-security-policy')).toBeTruthy()
      expect(response.headers.get('x-request-id')).toBeTruthy()
      if (method === 'GET')
        expect(await response.text()).not.toContain('route="/api/metrics"')
      if (method === 'HEAD') expect(await response.text()).toBe('')
    }
    expect(log).not.toHaveBeenCalled()
    expect(warning).not.toHaveBeenCalled()
    expect(tracer).not.toHaveBeenCalled()
  })

  it('wraps the Nitro fetch handler', async () => {
    const original = vi.fn(
      (request: Request): Response | Promise<Response> =>
        new Response(request.method === 'GET' ? 'original' : 'other')
    )
    const app = { fetch: original }
    telemetryPlugin(app as unknown as Parameters<NitroAppPlugin>[0])
    const response = await app.fetch(new Request('http://localhost/api/health'))
    expect(await response.text()).toBe('original')
    expect(response.headers.get('x-request-id')).toBeTruthy()
    expect(original).toHaveBeenCalledOnce()
  })

  it('returns informational responses without reconstructing them', async () => {
    const response = new Response(null)
    Object.defineProperty(response, 'status', { value: 101 })
    const result = await handleRequest(
      new Request('http://localhost/api/health'),
      () => response
    )
    expect(result).toBe(response)
  })

  it('returns 404 for disabled metrics', async () => {
    vi.stubEnv('METRICS_ENABLED', 'false')
    const response = await handleRequest(
      new Request('http://localhost/api/metrics'),
      async () => new Response()
    )
    expect(response.status).toBe(404)
  })

  it.each(['probe-1', 'invalid id', ''])(
    'uses one ID through the proxy for %s',
    async (id) => {
      const app = {
        fetch: async (request: Request) =>
          Response.json({
            requestId: request.headers.get('x-request-id'),
            body: await request.text(),
          }),
      }
      telemetryPlugin(app as unknown as Parameters<NitroAppPlugin>[0])
      const response = await app.fetch(
        new Request('http://localhost/api/v1/tasks', {
          method: 'POST',
          headers: id ? { 'x-request-id': id } : {},
          body: 'sample',
        })
      )
      const result = response.headers.get('x-request-id')
      expect(await response.json()).toEqual({
        requestId: result,
        body: 'sample',
      })
      if (id === 'probe-1') expect(result).toBe(id)
      else expect(result).toMatch(/^[a-f0-9-]{36}$/)
    }
  )
})
