import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, existsSync } from 'node:fs'

// Local-dev only: serve /api/attest from the repo .env attestor key so the real
// quote flow can be tested before deploy. Server-side middleware — the key is
// never in the client bundle. Production uses frontend/api/attest.js + env var.
function devAttestor() {
  return {
    name: 'dev-attestor',
    configureServer(server) {
      server.middlewares.use('/api/attest', async (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}') }
        let key = process.env.ATTESTOR_PRIVATE_KEY
        if (!key && existsSync('../.env')) {
          const m = readFileSync('../.env', 'utf8').match(/^ATTESTOR_PRIVATE_KEY=(.+)$/m)
          if (m) key = m[1].trim()
        }
        if (!key) { res.statusCode = 503; return res.end(JSON.stringify({ error: 'no attestor key' })) }
        let body = ''
        req.on('data', c => { body += c })
        req.on('end', async () => {
          try {
            process.env.ATTESTOR_PRIVATE_KEY = key
            const { default: handler } = await import('./api/attest.js')
            const fakeRes = {
              status(code) { res.statusCode = code; return this },
              json(obj) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)) },
            }
            await handler({ method: 'POST', body: JSON.parse(body || '{}') }, fakeRes)
          } catch {
            res.statusCode = 502; res.end(JSON.stringify({ error: 'attestor failed' }))
          }
        })
      })
    },
  }
}

export default defineConfig({ plugins: [react(), devAttestor()] })
