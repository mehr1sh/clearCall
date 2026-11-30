import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Circle, Loader2, AlertTriangle, X } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import type { UiKey } from '../i18n'
import type { Lang } from '../i18n/types'
import { STAGES, type AnalysisResult, type Stage } from '../analysis/types'
import { api, ApiError } from '../lib/api'
import { Button, Screen } from '../components/ui'
import type { AnalysisSource } from './AudioSelect'

const LABEL: Record<Stage, UiKey> = {
  uploading: 'stageUploading',
  validating: 'stageValidating',
  preparing: 'stagePreparing',
  transcribing: 'stageTranscribing',
  understanding: 'stageUnderstanding',
  evaluating: 'stageEvaluating',
  guidance: 'stageGuidance',
}

export interface OpenSession {
  id: string
  token: string
  result: AnalysisResult
}

/**
 * Uploads the recording and follows the backend's real stage transitions over Server-Sent
 * Events. No simulated progress: the only percentage shown is real upload bytes.
 */
export function Processing({ source, language, onDone, onCancel }: {
  source: AnalysisSource
  language: Lang | null
  onDone: (s: OpenSession) => void
  onCancel: () => void
}) {
  const { t } = usePrefs()
  const [stage, setStage] = useState<Stage>('uploading')
  const [upload, setUpload] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const session = useRef<{ id: string; token: string } | null>(null)
  const finished = useRef(false)

  useEffect(() => {
    const ctrl = new AbortController()
    let unsubscribe = () => {}
    let live = true
    finished.current = false
    setError(null)
    setStage('uploading')
    ;(async () => {
      try {
        const created = source.kind === 'file'
          ? await api.upload(source.file, language, (sent, total) => live && setUpload(total ? sent / total : null), ctrl.signal)
          : await api.analyseSample(source.sample.id, language)
        if (!live) { void api.remove(created.sessionId, created.token); return }
        session.current = { id: created.sessionId, token: created.token }
        const fetchResult = async () => {
          const result = await api.results(created.sessionId, created.token)
          if (!live) return
          finished.current = true
          onDone({ id: created.sessionId, token: created.token, result })
        }
        unsubscribe = api.events(created.sessionId, created.token, (s) => {
          if (!live) return
          if (s.stage) setStage(s.stage)
          if (s.state === 'done') void fetchResult().catch((e: ApiError) => live && setError(e.message))
          if (s.state === 'error') setError(s.error?.message ?? t('analysisFailed'))
        }, () => live && setError(t('backendOffline')))
      } catch (e) {
        if (!live || (e instanceof ApiError && e.code === 'cancelled')) return
        setError(e instanceof ApiError && e.code === 'backend_unreachable' ? t('backendOffline') : (e as Error).message)
      }
    })()
    return () => {
      live = false
      ctrl.abort()
      unsubscribe()
      // Leaving before results arrive cancels the session and deletes its files.
      if (session.current && !finished.current) void api.remove(session.current.id, session.current.token)
      session.current = null
    }
  }, [source, language, attempt, onDone, t])

  const current = STAGES.indexOf(stage)

  return (
    <Screen title={t('processingTitle')}>
      <p className="text-lg text-ink-soft">{t('processingBody')}</p>
      <ol aria-label={t('processingTitle')} className="flex flex-col rounded-3xl border border-line bg-surface px-4 py-2" aria-live="polite">
        {STAGES.map((s, i) => {
          const done = i < current
          const active = i === current && !error
          const failed = i === current && Boolean(error)
          return (
            <li key={s} aria-current={active ? 'step' : undefined}
              className={`flex min-h-12 items-center gap-3 py-2 ${failed ? 'text-danger-ink' : ''}`}>
              {done ? <CheckCircle2 aria-hidden className="size-6 shrink-0 text-teal" />
                : active ? <Loader2 aria-hidden className="size-6 shrink-0 animate-spin text-teal" />
                : failed ? <AlertTriangle aria-hidden className="size-6 shrink-0 text-danger-ink" />
                : <Circle aria-hidden className="size-6 shrink-0 text-line" />}
              <span className={`min-w-0 flex-1 [overflow-wrap:break-word] ${active ? 'font-semibold text-teal-dark' : done ? '' : 'text-ink-soft'}`}>{t(LABEL[s])}</span>
              {s === 'uploading' && active && upload !== null && <span className="text-sm font-semibold tabular-nums text-teal-dark">{Math.round(upload * 100)}%</span>}
            </li>
          )
        })}
      </ol>
      {error && (
        <div role="alert" className="rounded-2xl border border-danger-line bg-danger-soft p-4 text-danger-ink">
          <p className="font-semibold">{t('analysisFailed')}</p>
          <p className="mt-1">{error}</p>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-3">
        {error && <Button onClick={() => setAttempt((a) => a + 1)}>{t('tryAgain')}</Button>}
        <Button variant="secondary" icon={X} onClick={onCancel}>{t('cancel')}</Button>
        <p className="text-center text-sm text-ink-soft">{t('cancelNote')}</p>
      </div>
    </Screen>
  )
}
