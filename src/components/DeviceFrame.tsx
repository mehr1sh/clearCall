import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
import { CheckCircle2, CircleAlert, ServerCog } from 'lucide-react'
import type { ReadinessInfo } from '../analysis/types'
import { api, API_BASE } from '../lib/api'

const W = 390
const H = 844
const BEZEL = 14

/** Desktop browsers show the app in a phone-sized frame; phones and the Android app do not. */
function wantsFrame(): boolean {
  if (Capacitor.isNativePlatform()) return false
  const q = new URLSearchParams(window.location.search).get('frame')
  if (q === '0') return false
  if (q === '1') return true
  return window.matchMedia('(min-width: 700px) and (min-height: 600px) and (pointer: fine)').matches
}

function frameSrc(): string {
  const u = new URL(window.location.href)
  u.searchParams.set('frame', '0')
  return u.toString()
}

export function DeviceFrame({ children }: { children: ReactNode }) {
  const [framed, setFramed] = useState(wantsFrame)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const onResize = () => setFramed(wantsFrame())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-framed', framed)
    if (!framed) return
    const fit = () => setScale(Math.min(1, (window.innerHeight - 32) / (H + BEZEL * 2)))
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [framed])

  if (!framed) return <>{children}</>
  // The app itself runs inside the iframe; this window only draws the frame and demo panel.
  return (
    <div className="cc-desktop">
      {/* The wrapper takes the scaled size so the frame never overflows short desktop windows. */}
      <div style={{ width: (W + BEZEL * 2) * scale, height: (H + BEZEL * 2) * scale, flex: 'none' }}>
        <div className="cc-phone" style={{ width: W + BEZEL * 2, height: H + BEZEL * 2, padding: BEZEL, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {/* Same-origin iframe: the app gets a true 390 x 844 phone viewport (media queries, dvh). */}
          <iframe title="ClearCall" src={frameSrc()} className="cc-screen" style={{ width: W, height: H }} allow="autoplay; microphone" />
        </div>
      </div>
      <DemoPanel />
    </div>
  )
}

function Row({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-teal" /> : <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-ink" />}
      <span><span className="font-semibold">{label}</span>{detail && <span className="text-ink-soft"> · {detail}</span>}</span>
    </li>
  )
}

/** Outside the phone: what is running, so a screen recording shows the real setup. */
function DemoPanel() {
  const [h, setH] = useState<ReadinessInfo | null>(null)
  const [down, setDown] = useState(false)
  useEffect(() => {
    let live = true
    const load = () => api.health().then((x) => { if (live) { setH(x); setDown(false) } }, () => live && setDown(true))
    load()
    const id = setInterval(load, 10_000)
    return () => { live = false; clearInterval(id) }
  }, [])
  return (
    <aside className="cc-demo-panel" aria-label="Demo information">
      <p className="text-lg font-bold">ClearCall demo</p>
      <p className="mt-1 text-sm text-ink-soft">Recorded-call analysis. This prototype does not intercept live phone calls.</p>
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        <Row ok={!down && Boolean(h)} label="Local backend" detail={API_BASE} />
        <Row ok={Boolean(h?.ffmpeg)} label="FFmpeg" />
        <Row ok={Boolean(h?.ml.asr?.loaded)} label="SraVaani 1.0 (ASR)" detail={h?.ml.asr ? `${h.ml.asr.device}${h.ml.asr.loaded ? '' : ', not loaded'}` : h ? 'model service offline' : undefined} />
        <Row ok={Boolean(h?.ml.classifier?.loaded)} label="Yama Indic (context)" detail={h?.ml.classifier ? `${h.ml.classifier.device}${h.ml.classifier.loaded ? '' : ', not loaded'}` : undefined} />
      </ul>
      <p className="mt-4 flex items-start gap-2 text-xs text-ink-soft"><ServerCog aria-hidden className="mt-0.5 size-3.5 shrink-0" />No paid APIs. Models run on this computer.</p>
    </aside>
  )
}
