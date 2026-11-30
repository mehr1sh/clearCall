import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import type { ReadinessInfo } from '../analysis/types'
import type { UiKey } from '../i18n'
import { api } from '../lib/api'
import { useVoiceStatus, type VoiceState } from '../lib/speech'
import { Button, Screen } from '../components/ui'

type Health = { state: 'checking' } | { state: 'ok'; info: ReadinessInfo; at: Date } | { state: 'down'; at: Date }
type Tone = 'ok' | 'warn' | 'bad' | 'muted'

const DOT: Record<Tone, string> = { ok: 'bg-teal', warn: 'bg-amber-ink', bad: 'bg-danger-ink', muted: 'bg-line' }
const VOICE_KEY: Record<VoiceState, UiKey> = {
  loading: 'speechLoading', available: 'speechAvailable', fallback: 'speechFallback', unavailable: 'speechUnavailable', unsupported: 'speechUnsupported',
}

/** Device names are reported by the backend; show only a short, safe token (e.g. "cuda", "cpu"). */
const safeDevice = (d: string | null | undefined) => (d ? d.replace(/[^\w:.-]/g, '').slice(0, 24) : null)

/**
 * Settings → About ClearCall → System status. Live values from GET /api/health plus the browser's
 * own speech capability. Never shows tokens, paths, URLs or transcripts. Deliberately plain and
 * separate from the protection screens.
 */
export function SystemStatus({ onBack, session }: { onBack: () => void; session: 'none' | 'processing' | 'open' }) {
  const { t, bcp47 } = usePrefs()
  const [h, setH] = useState<Health>({ state: 'checking' })
  const voice = useVoiceStatus(bcp47)

  const check = useCallback(() => {
    setH({ state: 'checking' })
    api.health().then((info) => setH({ state: 'ok', info, at: new Date() }), () => setH({ state: 'down', at: new Date() }))
  }, [])
  useEffect(() => { check() }, [check])

  const info = h.state === 'ok' ? h.info : null
  const unknown = h.state === 'checking' ? t('diagChecking') : t('diagUnavailable')
  const model = (m: { loaded: boolean; device: string } | null | undefined): [Tone, string] =>
    !info ? ['muted', unknown] : info.ml.reachable && m?.loaded ? ['ok', t('diagLoaded')] : ['bad', t('diagUnavailable')]
  const dz = info?.diarization
  const device = safeDevice(info?.ml.asr?.device ?? info?.ml.classifier?.device)

  const rows: { label: string; tone: Tone; value: string; testId: string }[] = [
    { testId: 'api', label: t('diagApi'), tone: h.state === 'ok' ? 'ok' : h.state === 'down' ? 'bad' : 'muted', value: h.state === 'ok' ? t('diagConnected') : h.state === 'down' ? t('diagDisconnected') : t('diagChecking') },
    { testId: 'asr', label: t('diagAsr'), ...toRow(model(info?.ml.asr)) },
    { testId: 'classifier', label: t('diagClassifier'), ...toRow(model(info?.ml.classifier)) },
    {
      testId: 'diarization', label: t('diagDiarization'),
      ...toRow(!dz ? ['muted', unknown] : dz.status === 'ok' ? ['ok', `${t('diagAvailable')}${safeDevice(dz.device) ? ` · ${safeDevice(dz.device)}` : ''}`]
        : dz.status === 'disabled' ? ['muted', t('diagDisabled')] : ['warn', t('diagUnavailable')]),
    },
    { testId: 'device', label: t('diagDevice'), tone: device ? 'ok' : 'muted', value: device ?? unknown },
    { testId: 'ffmpeg', label: t('diagAudioTools'), ...toRow(!info ? ['muted', unknown] : info.ffmpeg ? ['ok', t('diagAvailable')] : ['bad', t('diagUnavailable')]) },
    {
      testId: 'speech', label: `${t('diagSpeech')} (${bcp47})`,
      tone: voice.state === 'available' ? 'ok' : voice.state === 'fallback' ? 'warn' : voice.state === 'loading' ? 'muted' : 'bad',
      value: t(VOICE_KEY[voice.state]),
    },
    { testId: 'sessions', label: t('diagSessions'), tone: 'muted', value: info && typeof info.activeSessions === 'number' ? String(info.activeSessions) : unknown },
    { testId: 'session', label: t('diagSession'), tone: 'muted', value: session === 'open' ? t('diagSessionOpen') : session === 'processing' ? t('processingTitle') : t('diagSessionNone') },
  ]

  return (
    <Screen onBack={onBack} backLabel={t('back')} title={t('systemStatus')}>
      <p className="text-ink-soft">{t('systemStatusBody')}</p>
      <dl data-testid="system-status" className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-canvas px-4">
        {rows.map((r) => (
          <div key={r.testId} data-testid={`diag-${r.testId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <dt className="min-w-0 flex-1 basis-[10rem] font-semibold [overflow-wrap:break-word]">{r.label}</dt>
            <dd className="flex min-w-0 items-center gap-2 text-ink-soft [overflow-wrap:anywhere]">
              <span aria-hidden className={`inline-block size-2.5 shrink-0 rounded-full ${DOT[r.tone]}`} />{r.value}
            </dd>
          </div>
        ))}
      </dl>
      {h.state !== 'checking' && <p className="text-sm text-ink-soft tabular-nums">{h.at.toLocaleTimeString()}</p>}
      <Button variant="secondary" icon={RefreshCw} onClick={check} disabled={h.state === 'checking'} className="w-full">{t('diagRefresh')}</Button>
    </Screen>
  )
}

function toRow([tone, value]: [Tone, string]) { return { tone, value } }
