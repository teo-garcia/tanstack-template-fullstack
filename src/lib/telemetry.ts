import { randomUUID } from 'node:crypto'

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
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]:
        process.env.OTEL_SERVICE_NAME || 'tanstack-template-fullstack',
    }),
    traceExporter: new OTLPTraceExporter(),
  })
  sdk.start()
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

type RouteMatcher = Pick<typeof router, 'getMatchedRoutes'>

export function routePattern(
  pathname: string,
  matcher: RouteMatcher = router
): string {
  const [, params, route] = matcher.getMatchedRoutes(pathname)
  if (!route || params['**']) return 'unmatched'
  return route.fullPath.replace(/\$([A-Za-z0-9_]+)/g, ':$1').replace(/\$/g, '*')
}

export function requestId(request: Request): string {
  const id = request.headers.get('x-request-id')
  return id && /^[A-Za-z0-9._-]{1,128}$/.test(id) ? id : randomUUID()
}

export async function handleRequest(
  request: Request,
  next: (request: Request) => Response | Promise<Response>
): Promise<Response> {
  const pathname = new URL(request.url).pathname
  const id = requestId(request)
  const method = methods.has(request.method) ? request.method : 'OTHER'
  let route =
    pathname === '/api/metrics' ? '/api/metrics' : routePattern(pathname)
  const start = performance.now()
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
        if (pathname === '/api/metrics') {
          if (process.env.METRICS_ENABLED === 'false')
            return new Response('Not Found', { status: 404 })
          return new Response(await registry.metrics(), {
            headers: { 'content-type': registry.contentType },
          })
        }
        return next(request)
      }
    )
    status = response.status
    if (route === 'unmatched' && status >= 200 && status < 400) {
      route = pathname.startsWith('/assets/') ? '/assets/*' : '/*'
      span.updateName(`${method} ${route}`)
      span.setAttribute('http.route', route)
    }
    const headers = new Headers(response.headers)
    headers.set('x-request-id', id)
    return new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    })
  } catch (error) {
    span.setStatus({ code: SpanStatusCode.ERROR })
    throw error
  } finally {
    const duration = performance.now() - start
    span.setAttribute('http.response.status_code', status)
    span.end()
    if (pathname !== '/api/metrics') {
      const labels = { method, route, status: String(status) }
      requests.inc(labels)
      durations.observe(labels, duration / 1000)
    }
    if (process.env.NODE_ENV === 'production') {
      console.log(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'info',
          msg: 'request',
          method,
          route,
          status,
          duration_ms: duration,
          request_id: id,
        })
      )
    }
  }
}
