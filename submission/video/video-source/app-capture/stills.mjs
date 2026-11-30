// Real-app screenshots for the pitch deck (real backend + models), 390x844 CSS px at 3x.
import { createRequire } from 'module'
import path from 'path'
const [BASE, OUT, PW] = process.argv.slice(2)
const require = createRequire(import.meta.url)
const { chromium } = require(PW)
const REPO = '/home/mehirizz/IIITH/3-1/ehhe'
const b = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`, args: ['--autoplay-policy=no-user-gesture-required'] })
async function run(file, shots) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
  await p.addInitScript(() => { try { localStorage.setItem('CapacitorStorage.clearcall.prefs.v1', JSON.stringify({ onboarded: true, lang: 'en', textSize: 'normal', speed: 'normal', contact: { name: 'Meera', phone: '+91 90000 00000' } })) } catch {} })
  await p.goto(BASE + '?frame=0'); await p.getByRole('button', { name: 'Start Protection' }).waitFor()
  if (shots.home) await p.screenshot({ path: path.join(OUT, shots.home) })
  await p.getByRole('button', { name: 'Start Protection' }).click()
  const fcP = p.waitForEvent('filechooser'); await p.getByRole('button', { name: /Import an audio file/ }).click()
  let fc = await Promise.race([fcP, p.waitForTimeout(1500).then(() => null)])
  if (!fc) { const c2 = p.waitForEvent('filechooser'); await p.locator('input[type=file]').first().evaluate((i) => i.click()); fc = await c2 }
  await fc.setFiles(path.join(REPO, file))
  await p.getByRole('button', { name: /analyse/i }).first().waitFor(); await p.waitForTimeout(1200)
  if (shots.select) await p.screenshot({ path: path.join(OUT, shots.select) })
  await p.getByRole('button', { name: /analyse/i }).first().click()
  await p.waitForTimeout(1300)
  if (shots.processing) await p.screenshot({ path: path.join(OUT, shots.processing) })
  await p.waitForSelector('audio:not([controls])', { state: 'attached', timeout: 120000 }); await p.waitForTimeout(800)
  await p.getByRole('button', { name: /^play/i }).first().click()
  if (shots.warning) {
    await p.waitForFunction(() => document.querySelector('audio:not([controls])').currentTime > 11.4 && document.querySelector('[role=alert]'), null, { timeout: 60000 })
    await p.waitForTimeout(3600)
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400)
    await p.screenshot({ path: path.join(OUT, 'app-session.png') })
    await p.locator('[role=alert]').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
    await p.screenshot({ path: path.join(OUT, shots.warning) })
  }
  if (shots.verdict) {
    await p.waitForFunction(() => document.querySelector('audio:not([controls])').ended, null, { timeout: 90000 }); await p.waitForTimeout(1200)
    await p.getByText(/No strong suspicious evidence/i).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
    await p.screenshot({ path: path.join(OUT, shots.verdict) })
  }
  await p.close()
}
await run('datasets/demo/staged-demo-call-1.wav', { home: 'app-home.png', select: 'app-select.png', processing: 'app-processing.png', warning: 'app-warning.png' })
await run('datasets/demo/staged-demo-call-2.wav', { verdict: 'app-ordinary.png' })
await b.close()
