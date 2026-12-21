// Every type here is read from schema.d.ts by path. schema.d.ts is generated
// (pnpm api:types) and never edited by hand; schema names differ per backend,
// paths do not.
import type { paths } from './schema'

type Json<Response> = Response extends {
  content: { 'application/json': infer Body }
}
  ? Body
  : never

type TaskResponse =
  paths['/api/v1/tasks/{id}']['get']['responses'][200]['content']['application/json']

export type Task = TaskResponse['data']

export type TaskList =
  paths['/api/v1/tasks']['get']['responses'][200]['content']['application/json']['data']

export type CreateTaskInput = Json<
  NonNullable<paths['/api/v1/tasks']['post']['requestBody']>
>

export type ListTasksParams = NonNullable<
  paths['/api/v1/tasks']['get']['parameters']['query']
>

export type FieldErrors = Record<string, string[]>
