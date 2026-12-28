<div align="center">

# TanStack Template Fullstack

**Production-ready TanStack Start starter with TypeScript, Tailwind CSS, and
modern testing**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-24+-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-11+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![TanStack Start](https://img.shields.io/badge/TanStack_Start-1.x-FF4154?logo=react)](https://tanstack.com/start)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)

Part of the [@teo-garcia/stack](https://github.com/teo-garcia/stack) ecosystem

</div>

---

## Features

| Category         | Technologies                                      |
| ---------------- | ------------------------------------------------- |
| **Framework**    | TanStack Start with file-based routing and SSR    |
| **Bundler**      | Vite 8                                            |
| **UI**           | React 19, Tailwind CSS 4, Lucide Icons            |
| **Data**         | TanStack Query for server state, server functions |
| **Type Safety**  | TypeScript with strict mode                       |
| **Testing**      | Vitest, Testing Library, Playwright, MSW          |
| **Code Quality** | ESLint, Prettier, Husky, lint-staged              |

---

## Requirements

- Node.js 24+
- pnpm 11+

---

## Quick Start

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm dev
```

The app starts on `http://localhost:3000`.

### Development with Docker Compose

Run `docker compose up --build` to start the app on its own. The home page and
`/api/health` work without a backend. For API forwarding, set `API_BASE_URL` to
an address reachable from the container, such as
`http://host.docker.internal:3001` for a host backend on Docker Desktop.

Use `APP_PORT=3100 docker compose up --build` for `http://localhost:3100`.
Compose uses `APP_PORT`, then `PORT`, then 3000. The app listens on 3000 inside
the container. With a numeric host port, `VITE_PUBLIC_URL` defaults to
`http://localhost:<port>`. To bind to loopback, set the matching public URL
explicitly.

```bash
APP_PORT=127.0.0.1:3100 VITE_PUBLIC_URL=http://127.0.0.1:3100 docker compose up --build
```

When upgrading, comment out the old `APP_PORT` default in `.env` to use the
`PORT` fallback. For an automatic public URL with a numeric port, comment out
the old `VITE_PUBLIC_URL` default. If the previous database and Redis services
are unused, run `docker compose down` with the old file before upgrading. This
preserves their named volumes.

---

Run `make help` to list the available shortcuts for the pnpm scripts.

---

## Scripts

| Command             | Description                            |
| ------------------- | -------------------------------------- |
| `pnpm dev`          | Start development server               |
| `pnpm build`        | Create production build                |
| `pnpm start`        | Run production server                  |
| `pnpm test`         | Run unit tests                         |
| `pnpm test:browser` | Run browser tests                      |
| `pnpm test:e2e`     | Run Playwright E2E tests               |
| `pnpm coverage`     | Run tests with coverage                |
| `pnpm check`        | Run lint, typecheck, format, and tests |
| `pnpm lint:es`      | Lint and fix with ESLint               |
| `pnpm lint:ts`      | TypeScript type checking               |
| `pnpm format`       | Format with Prettier                   |
| `pnpm api:types`    | Generate client types from the backend |

---

## Project Structure

| Path              | Purpose                     |
| ----------------- | --------------------------- |
| `src/routes/`     | File-based routes           |
| `src/components/` | Shared UI components        |
| `src/lib/`        | Configuration and utilities |
| `src/client.tsx`  | Client entry (hydration)    |
| `src/server.ts`   | Server entry                |
| `src/router.tsx`  | Router instance factory     |
| `public/`         | Static assets               |
| `e2e/`            | Playwright E2E tests        |

---

## Connecting a Backend

Any backend template that serves `/api/v1/tasks` works (Nest, Adonis, FastAPI,
Django, Spring, Gin, ...). Set the server-only `API_BASE_URL` and the browser
keeps calling same-origin `/api/v1/*`:

```bash
# in the backend: run it on another port (several default to 3000)
PORT=3001 pnpm start        # or the backend's equivalent

# in this app
API_BASE_URL=http://localhost:3001 pnpm dev
```

`src/routes/api.v1.$.ts` forwards the method, query, body, `content-type`,
`accept`, `x-request-id` and `x-forwarded-for` to `API_BASE_URL` when the
request arrives (not at build time). It never forwards cookies or authorization,
only calls `API_BASE_URL`, accepts bodies up to 1 MiB, and does not follow
redirects. Failures use the standard error envelope: `503` when `API_BASE_URL`
is unset, `502` when the backend is unreachable or redirects, `504` after 10
seconds. `/api/health` and `/api/metrics` are not affected.

`src/lib/api/client.ts` has `listTasks` and `createTask`, and
`src/lib/hooks/use-tasks.ts` wraps them as `useTasks` and `useCreateTask`
(TanStack Query). Failures throw `ApiError` with the status, message, request id
and `errors`, a map of field name to messages
(`{ title: ['must not be empty'] }`) for a 422. The client uses relative URLs,
so it runs in the browser only; call it from queries and mutations, not from
route loaders.

The types come from the backend. `src/lib/api/schema.d.ts` is generated and
committed; never edit it. After the backend API changes, regenerate it:

```bash
API_BASE_URL=http://localhost:3001 pnpm api:types   # reads $API_BASE_URL/openapi.json
API_SPEC=./openapi.json pnpm api:types              # or a file or URL
```

`src/lib/api/types.ts` reads each type from the schema by path, so a changed
backend shows up as a type error here rather than at runtime. There is no
authentication.

`x-forwarded-for` is passed through as received. Behind a reverse proxy that
appends the client address, set `TRUST_PROXY_HOPS=1` in the backend so rate
limits follow each client; otherwise the backend sees every user as this server.

---

## Route States

TanStack Router conventions own route-state wiring:

| File                                     | Purpose                                             |
| ---------------------------------------- | --------------------------------------------------- |
| `src/router.tsx`                         | Router-wide pending, error, and not-found defaults  |
| `src/routes/__root.tsx`                  | Root route pending, error, and not-found components |
| `src/components/route-state/route-state` | Shared local state UI                               |

---

## Security Headers

`src/server.ts` applies the default security headers in the TanStack Start
server entry. `vercel.json` applies the same deployment headers to static
assets: Content Security Policy, Cross-Origin-Opener-Policy, Permissions-Policy,
Referrer-Policy, X-Content-Type-Options, and X-Frame-Options.

HSTS is intentionally deployment-owned because TLS termination and domain
preload policy belong to the hosting layer.

`pnpm test:e2e` also runs an axe-core accessibility check (serious and critical
violations fail) on the home and not-found pages in light and dark mode.

---

## Server telemetry

`GET /api/metrics` exposes Prometheus request and Node process metrics. Set
`METRICS_ENABLED=false` to disable it. Requests have an `x-request-id` response
header; valid incoming IDs are reused. Production request logs are JSON lines.
Collect stdout and stderr. Log duration includes the streamed body in Node.
Disconnects log status 499. Warnings cover 4xx responses and errors cover 5xx.
Development uses one readable line per request. Metrics and spans measure time
to response headers. Metrics scrapes are excluded.

Set `OTEL_ENABLED=true` to export server traces over OTLP/HTTP. The service name
comes from `OTEL_SERVICE_NAME` (default `tanstack-template-fullstack`), and
`OTEL_EXPORTER_OTLP_ENDPOINT` configures the collector base URL (default
`http://localhost:4318`). The application can run without a collector.

---

## Shared Configs

| Package                              | Role                |
| ------------------------------------ | ------------------- |
| `@teo-garcia/eslint-config-shared`   | ESLint rules        |
| `@teo-garcia/prettier-config-shared` | Prettier formatting |
| `@teo-garcia/tsconfig-shared`        | TypeScript settings |
| `@teo-garcia/vitest-config-shared`   | Test configuration  |

---

## Related Templates

| Template                          | Description                 |
| --------------------------------- | --------------------------- |
| `next-template-fullstack`         | Next.js full-stack app      |
| `react-router-template-fullstack` | React Router full-stack app |
| `nest-template-monolith`          | NestJS backend              |
| `fastapi-template-monolith`       | FastAPI backend             |

---

## License

MIT

---

<div align="center">
  <sub>Built by <a href="https://github.com/teo-garcia">teo-garcia</a></sub>
</div>
