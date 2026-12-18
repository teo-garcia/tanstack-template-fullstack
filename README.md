<div align="center">

# TanStack Template Fullstack

**Production-ready TanStack Start starter with TypeScript, Tailwind CSS, and
modern testing**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-24+-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-10+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![TanStack Start](https://img.shields.io/badge/TanStack_Start-1.x-FF4154?logo=react)](https://tanstack.com/start)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)

Part of the [@teo-garcia/templates](https://github.com/teo-garcia/templates)
ecosystem

</div>

---

## Features

| Category         | Technologies                                      |
| ---------------- | ------------------------------------------------- |
| **Framework**    | TanStack Start with file-based routing and SSR    |
| **Bundler**      | Vite 7                                            |
| **UI**           | React 19, Tailwind CSS 4, Lucide Icons            |
| **Data**         | TanStack Query for server state, server functions |
| **Type Safety**  | TypeScript with strict mode                       |
| **Testing**      | Vitest, Testing Library, Playwright, MSW          |
| **Code Quality** | ESLint, Prettier, Husky, lint-staged              |

---

## Requirements

- Node.js 24+
- pnpm 10+

---

## Quick Start

```bash
pnpm install
cp .env.example .env
pnpm dev
```

The app starts on `http://localhost:3000`.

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
Request durations and spans measure time to response headers (time to first
byte), not completion of a streamed body.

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
| `expo-template-mobile`            | Expo mobile app             |
| `nest-template-monolith`          | NestJS backend              |
| `nest-template-microservice`      | NestJS microservice         |
| `fastapi-template-monolith`       | FastAPI backend             |

---

## License

MIT

---

<div align="center">
  <sub>Built by <a href="https://github.com/teo-garcia">teo-garcia</a></sub>
</div>
