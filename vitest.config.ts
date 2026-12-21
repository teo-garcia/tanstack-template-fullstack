import shared from '@teo-garcia/vitest-config-shared'
import { defineConfig, mergeConfig } from 'vitest/config'

export default mergeConfig(
  defineConfig(shared),
  defineConfig({
    resolve: {
      tsconfigPaths: true,
    },
    test: {
      setupFiles: ['./vitest.setup.ts'],
      projects: [
        {
          extends: true,
          test: {
            name: 'browser',
            exclude: ['src/lib/telemetry.test.ts', 'src/**/*.server.test.ts'],
          },
        },
        {
          resolve: { tsconfigPaths: true },
          test: {
            name: 'server',
            include: ['src/lib/telemetry.test.ts', 'src/**/*.server.test.ts'],
            browser: { enabled: false },
          },
        },
      ],
    },
  })
)
