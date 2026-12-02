/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/**
 * Dev-only: lets the running app save figures straight into docs/figures
 * (used to capture the report figures). Never part of the build.
 */
function figureSink(): Plugin {
  const root = resolve(__dirname, '../docs')
  return {
    name: 'figure-sink',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__figure', (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? ''
        if (req.method !== 'POST' || !/^(screenshots\/)?[\w.-]+\.(png|csv)$/.test(name)) {
          res.statusCode = 400
          res.end('bad request')
          return
        }
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          const file = resolve(root, name.startsWith('screenshots/') ? name : `figures/${name}`)
          mkdirSync(resolve(file, '..'), { recursive: true })
          writeFileSync(file, Buffer.concat(chunks))
          res.end('saved')
        })
      })
    },
  }
}

// base './' so the static build works on GitHub Pages under any repo path.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), figureSink()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
