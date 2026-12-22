import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'

import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions'
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client'

import { getRouter } from '../router'
import { logFailure, logRequest } from './logger'
import { securityHeaders } from './security-headers'

const registry = new Registry()
collectDefaultMetrics({ register: registry })
const requests = new Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status'],
  registers: [registry],
})
const durations = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  registers: [registry],
})

if (process.env.OTEL_ENABLED === 'true') {
  try {
    const sdk = new NodeSDK({
      resource: resourceFromAttributes({
        [ATTR_SERVICE_NAME]:
          process.env.OTEL_SERVICE_NAME || 'tanstack-template-fullstack',
      }),
      traceExporter: new OTLPTraceExporter(),
    })
    sdk.start()
    process.once('SIGTERM', () => {
      void sdk.shutdown().catch(() => logFailure('telemetry_shutdown_failed'))
    })
  } catch {
    logFailure('telemetry_startup_failed')
  }
}

const router = getRouter()
const methods = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'TRACE',
  'CONNECT',
])

const rootAssets = new Set([
  '/favicon.ico',
  '/robots.txt',
  '/sitemap.xml',
  '/mockServiceWorker.js',
])

type RouteMatcher = Pick<typeof router, 'getMatchedRoutes'>

export function routePattern(
  pathname: string,
  matcher: RouteMatcher = router
): string {
  try {
    const [, params, route] = matcher.getMatchedRoutes(pathname)
    if (!route || params['**']) return 'unmatched'
    return route.fullPath
      .replace(/\$([A-Za-z0-9_]+)/g, ':$1')
      .replace(/\$/g, '*')
  } catch {
    return 'unmatched'
  }
}

export function requestId(request: Request): string {
  const id = request.headers.get('x-request-id')
  return id && /^[A-Za-z0-9._-]{1,128}$/.test(id) ? id : randomUUID()
}

// Nitro's Node adapter exposes the native response for streamed bodies.
type ServerRequest = Request & { runtime?: { node?: { res?: ServerResponse } } }

export async function handleRequest(
  request: ServerRequest,
  next: (request: Request) => Response | Promise<Response>
): Promise<Response> {
  const pathname = new URL(request.url).pathname
  const id = requestId(request)
  // Nitro passes this same request to the API proxy. Keep the body stream intact.
  request.headers.set('x-request-id', id)
  const method = methods.has(request.method) ? request.method : 'OTHER'
  if (pathname === '/api/metrics') {
    const headers = new Headers(Object.fromEntries(securityHeaders))
    headers.set('x-request-id', id)
    if (process.env.METRICS_ENABLED === 'false')
      return new Response('Not Found', { status: 404, headers })
    if (method !== 'GET' && method !== 'HEAD') {
      headers.set('allow', 'GET, HEAD')
      return new Response('Method Not Allowed', { status: 405, headers })
    }
    headers.set('content-type', registry.contentType)
    return new Response(method === 'HEAD' ? null : await registry.metrics(), {
      headers,
    })
  }
  let malformedPath = false
  try {
    // Use the result so production bundling retains validation and its errors.
    malformedPath = decodeURI(pathname).length === 0
  } catch {
    malformedPath = true
  }
  let route = malformedPath ? 'unmatched' : routePattern(pathname)
  const start = performance.now()
  const res = request.runtime?.node?.res
  const complete = (status: number) => {
    const durationMs = Math.round((performance.now() - start) * 10) / 10
    logRequest({ method, route, status, durationMs, id })
  }
  // Node emits close on both normal completion and interruption.
  res?.once('close', () =>
    complete(res.writableFinished ? res.statusCode : 499)
  )
  const parent = propagation.extract(
    context.active(),
    Object.fromEntries(request.headers)
  )
  const span = trace.getTracer('web-telemetry').startSpan(
    `${method} ${route}`,
    {
      kind: SpanKind.SERVER,
      attributes: { 'http.request.method': method, 'http.route': route },
    },
    parent
  )
  let status = 500
  try {
    const response = await context.with(
      trace.setSpan(parent, span),
      async () => {
        if (malformedPath) {
          return new Response('Bad Request', {
            status: 400,
            headers: Object.fromEntries(securityHeaders),
          })
        }
        return next(request)
      }
    )
    status = response.status
    if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
    if (route === 'unmatched') {
      if ((status >= 200 && status < 300) || status === 304) {
        if (pathname.startsWith('/assets/')) route = '/assets/*'
        else if (rootAssets.has(pathname)) route = '/*'
      }
      if (route === 'unmatched' && status >= 300 && status < 400)
        route = 'redirect'
      span.updateName(`${method} ${route}`)
      span.setAttribute('http.route', route)
    }
    if (status < 200) return response
    const headers = new Headers(response.headers)
    headers.set('x-request-id', id)
    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    })
  } catch (error) {
    span.recordException('request_failed')
    span.setStatus({ code: SpanStatusCode.ERROR })
    throw error
  } finally {
    const duration = performance.now() - start
    span.setAttribute('http.response.status_code', status)
    span.end()
    const labels = { method, route, status: String(status) }
    requests.inc(labels)
    durations.observe(labels, duration / 1000)
    if (!res) complete(request.signal.aborted ? 499 : status)
  }
}
