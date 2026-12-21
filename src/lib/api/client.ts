import type {
  CreateTaskInput,
  FieldErrors,
  ListTasksParams,
  Task,
  TaskList,
} from './types'

export class ApiError extends Error {
  readonly status: number
  readonly errors: FieldErrors
  readonly requestId: string | undefined

  constructor(init: {
    status: number
    message: string
    errors?: FieldErrors
    requestId?: string
  }) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.errors = init.errors ?? {}
    this.requestId = init.requestId
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A 422 carries { "<field>": ["message", ...] }. Anything else becomes {}. */
const parseFieldErrors = (errors: unknown): FieldErrors => {
  if (!isRecord(errors)) return {}
  const parsed: FieldErrors = {}
  for (const [field, messages] of Object.entries(errors)) {
    if (
      !Array.isArray(messages) ||
      !messages.every((message) => typeof message === 'string')
    ) {
      return {}
    }
    parsed[field] = messages
  }
  return parsed
}

const toApiError = async (response: Response): Promise<ApiError> => {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = undefined
  }

  const requestId =
    (isRecord(body) &&
    isRecord(body.meta) &&
    typeof body.meta.requestId === 'string'
      ? body.meta.requestId
      : undefined) ??
    response.headers.get('x-request-id') ??
    undefined

  return new ApiError({
    status: response.status,
    message:
      isRecord(body) && typeof body.message === 'string'
        ? body.message
        : `Request failed with status ${response.status}`,
    errors: isRecord(body) ? parseFieldErrors(body.errors) : {},
    requestId,
  })
}

type RequestOptions = {
  method?: string
  body?: unknown
  query?: Record<string, string | number | null | undefined>
  signal?: AbortSignal
}

/**
 * Calls same-origin /api/v1/*, unwraps the success envelope, throws ApiError
 * otherwise. Browser only: a relative URL does not resolve during server
 * rendering, so call it from query and mutation functions, not route loaders.
 */
export const apiRequest = async <T>(
  path: string,
  { method = 'GET', body, query, signal }: RequestOptions = {}
): Promise<T> => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) search.set(key, String(value))
  }
  const qs = search.size > 0 ? `?${search}` : ''

  let response: Response
  try {
    response = await fetch(`/api/v1${path}${qs}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error
    throw new ApiError({ status: 0, message: 'Network request failed' })
  }

  if (!response.ok) throw await toApiError(response)

  if (response.status === 204) return undefined as T

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError({
      status: response.status,
      message: 'Backend returned an invalid response',
    })
  }
  if (!isRecord(payload) || payload.success !== true || !('data' in payload)) {
    throw new ApiError({
      status: response.status,
      message: 'Backend returned an unexpected response shape',
    })
  }
  return payload.data as T
}

export const listTasks = (params: ListTasksParams = {}, signal?: AbortSignal) =>
  apiRequest<TaskList>('/tasks', { query: { ...params }, signal })

export const createTask = (input: CreateTaskInput) =>
  apiRequest<Task>('/tasks', { method: 'POST', body: input })
