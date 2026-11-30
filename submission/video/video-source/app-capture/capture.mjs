// Records the REAL ClearCall app (real backend + models) for the demo video.
// No mocks: audio upload, transcript and warnings come from the running API.
// Usage: node capture.mjs <baseUrl> <outDir> <playwright-core path>
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
const [BASE, OUT, PW] = process.argv.slice(2)
const require = createRequire(import.meta.url)
const { chromium } = require(PW)
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`
const REPO = '/home/mehirizz/IIITH/3-1/ehhe'
fs.mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ executablePath: EXE, args: ['--autoplay-policy=no-user-gesture-required'] })
const marks = []
async function flow(name, file, play) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, recordVideo: { dir: OUT, size: { width: 780, height: 1688 } } })
  await ctx.addInitScript(() => {
    try { localStorage.setItem('CapacitorStorage.clearcall.prefs.v1', JSON.stringify({ onboarded: true, lang: 'en', textSize: 'normal', speed: 'normal', contact: { name: 'Meera', phone: '+91 90000 00000' } })) } catch {}
    window.__ev = []
    for (const t of ['playing', 'pause', 'seeked', 'ended']) document.addEventListener(t, (e) => { if (e.target.tagName === 'AUDIO' && !e.target.controls) window.__ev.push({ type: t, ct: e.target.currentTime, now: Date.now() }) }, true)
  })
  const t0 = Date.now()
  const p = await ctx.newPage()
  const mark = (label) => marks.push({ flow: name, label, t: (Date.now() - t0) / 1000 })
  await p.goto(BASE + '?frame=0')
  await p.getByRole('button', { name: 'Start Protection' }).waitFor()
  mark('home'); await p.waitForTimeout(2500)
  await p.getByRole('button', { name: 'Start Protection' }).click()
  await p.getByRole('button', { name: /Import an audio file/ }).waitFor(); mark('choose'); await p.waitForTimeout(1800)
  const chooser = p.waitForEvent('filechooser')
  await p.getByRole('button', { name: /Import an audio file/ }).click()
  await p.waitForTimeout(600)
  // The import screen has its own "choose file" control; trigger it if the first click opened the screen.
  let fc = await Promise.race([chooser, p.waitForTimeout(1500).then(() => null)])
  if (!fc) { const c2 = p.waitForEvent('filechooser'); await p.locator('input[type=file]').first().evaluate((i) => i.click()); fc = await c2 }
  await fc.setFiles(path.join(REPO, file))
  await p.getByRole('button', { name: /analyse/i }).first().waitFor(); mark('selected')
  await p.waitForTimeout(3500) // show file name, duration, preview player and consent text
  await p.mouse.wheel(0, 500); await p.waitForTimeout(1500)
  await p.getByRole('button', { name: /analyse/i }).first().click(); mark('processing')
  await p.waitForSelector('audio:not([controls])', { state: 'attached', timeout: 120000 }); mark('session')
  await p.waitForTimeout(2500)
  await p.getByRole('button', { name: /^play/i }).first().click(); mark('play')
  await play(p, mark)
  const ev = await p.evaluate(() => window.__ev)
  await ctx.close()
  const video = await p.video().path()
  return { name, file, t0, video, ev: ev.map((e) => ({ ...e, t: (e.now - t0) / 1000 })) }
}
const scam = await flow('scam', 'datasets/demo/staged-demo-call-1.wav', async (p, mark) => {
  await p.waitForFunction(() => document.querySelector('audio:not([controls])').ended, null, { timeout: 120000 }); mark('ended')
  await p.waitForTimeout(1500)
  // Show the warning card and the analysis details (models, evidence) at the end.
  const alert = p.locator('[role=alert]').first()
  await alert.scrollIntoViewIfNeeded(); mark('warning-card'); await p.waitForTimeout(4000)
  const details = p.getByText('Analysis details').first()
  await details.scrollIntoViewIfNeeded(); await details.click().catch(() => {}); await p.waitForTimeout(800)
  await p.mouse.wheel(0, 350); mark('details'); await p.waitForTimeout(4500)
})
const legit = await flow('legit', 'datasets/demo/staged-demo-call-2.wav', async (p, mark) => {
  await p.waitForFunction(() => document.querySelector('audio:not([controls])').ended, null, { timeout: 120000 }); mark('ended')
  await p.waitForTimeout(1200)
  await p.getByText(/No strong suspicious evidence/i).first().scrollIntoViewIfNeeded().catch(() => {}); mark('verdict')
  await p.waitForTimeout(4500)
})
fs.writeFileSync(path.join(OUT, 'capture-log.json'), JSON.stringify({ flows: [scam, legit], marks }, null, 1))
console.log(JSON.stringify({ marks, scamEv: scam.ev, legitEv: legit.ev, videos: [scam.video, legit.video] }, null, 0))
await b.close()
