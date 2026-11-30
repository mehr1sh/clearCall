import { createRequire } from 'module'
const require = createRequire(import.meta.url)
const { chromium } = require(process.argv[2])
const b = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome` })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
for (const id of ['bezel', 'pipeline', 'privacy', 'results']) {
  await p.goto(`file://${process.cwd()}/cards.html?id=${id}`); await p.waitForTimeout(300)
  await p.screenshot({ path: `${id}.png`, omitBackground: id === 'bezel' })
}
await b.close()
