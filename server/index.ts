import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { config } from './config'
import { routes } from './api/routes'
import { deleteAll, initTmpRoot, reap } from './sessions/session-manager'

export async function buildApp() {
  // Request logging is off: URLs carry session tokens and we never log content.
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024 })
  await app.register(multipart, { limits: { fileSize: config.maxUploadBytes, files: 1, fields: 4 } })
  await app.register(routes)
  return app
}

async function main() {
  await initTmpRoot()
  const app = await buildApp()
  const reaper = setInterval(() => void reap(), 60_000)
  const shutdown = async () => {
    clearInterval(reaper)
    await deleteAll()
    await app.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  await app.listen({ port: config.port, host: config.host })
  console.log(`ClearCall API on http://${config.host}:${config.port} (model service ${config.mlUrl})`)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) void main()
