import loglevel from 'loglevel'

export const logger = loglevel.getLogger('app')
logger.setLevel('info', false)

export function logFailure(
  msg: 'telemetry_startup_failed' | 'telemetry_shutdown_failed'
) {
  logger.error(
    process.env.NODE_ENV === 'production'
      ? JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          msg,
        })
      : msg
  )
}

export function logRequest({
  method,
  route,
  status,
  durationMs,
  id,
}: {
  method: string
  route: string
  status: number
  durationMs: number
  id: string
}) {
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
  logger[level](
    process.env.NODE_ENV === 'production'
      ? JSON.stringify({
          timestamp: new Date().toISOString(),
          level,
          msg: 'request',
          method,
          route,
          status,
          duration_ms: durationMs,
          request_id: id,
        })
      : `${level} request ${method} ${route} ${status} ${durationMs}ms id=${id}`
  )
}
