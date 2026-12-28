import base from '@teo-garcia/eslint-config-shared/base'
import playwright from '@teo-garcia/eslint-config-shared/playwright'
import react from '@teo-garcia/eslint-config-shared/react'
import { defineConfig } from 'eslint/config'

export default defineConfig([
  {
    ignores: [
      '.vercel*',
      'vercel.ts',
      'src/routeTree.gen.ts',
      'src/lib/api/schema.d.ts',
      '.output/**',
    ],
  },
  ...base,
  ...react,
  ...playwright,
  { rules: { 'no-console': 'error' } },
])
