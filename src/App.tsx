import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { PrefsProvider, usePrefs } from './state/prefs'
import { SCENARIOS } from './data/scenarios'
import type { ScenarioId } from './i18n'
import { stopCommandRecognition, stopSpeaking } from './lib/speech'
import { runBackHandlers } from './lib/backButton'
import { Setup } from './screens/Setup'
import { Home } from './screens/Home'
import { Scenarios } from './screens/Scenarios'
import { Session } from './screens/Session'
import { Warning } from './screens/Warning'
import { Settings } from './screens/Settings'
import { AudioSelect, type AnalysisSource } from './screens/AudioSelect'
import { Processing, type OpenSession } from './screens/Processing'
import { RecordedSession } from './screens/RecordedSession'
import { SystemStatus } from './screens/SystemStatus'
import type { SampleInfo } from './analysis/types'
import { api } from './lib/api'
import type { Lang } from './i18n/types'

export type Route =
  | { name: 'setup' }
  | { name: 'home' }
  | { name: 'scenarios' }
  | { name: 'session'; id: ScenarioId; run: number }
  | { name: 'warning'; id: ScenarioId; lastLine: number }
  | { name: 'settings' }
  | { name: 'import'; sample?: SampleInfo }
  | { name: 'processing'; source: AnalysisSource; language: Lang | null; run: number }
  | { name: 'recording'; session: OpenSession }
  | { name: 'status' }

function Router() {
  const { prefs, t } = usePrefs()
  const [stack, setStack] = useState<Route[]>(() => [prefs.onboarded ? { name: 'home' } : { name: 'setup' }])
  const [toast, setToast] = useState('')
  const route = stack[stack.length - 1]

  const push = useCallback((r: Route) => setStack((s) => [...s, r]), [])
  const resetTo = useCallback((r: Route) => setStack([r]), [])
  const pop = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), [])

  useEffect(() => { window.scrollTo(0, 0) }, [route])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(id)
  }, [toast])

  /** Ends a practice session: stops audio and drops all transcript and detection state. */
  const endSession = useCallback(() => {
    stopSpeaking()
    stopCommandRecognition()
    resetTo({ name: 'home' })
    setToast(t('sessionEnded'))
  }, [resetTo, t])

  /** Ends a recorded-call session. The backend has already deleted its audio and transcript. */
  const endRecording = useCallback((cleared: boolean) => {
    stopSpeaking()
    resetTo({ name: 'home' })
    setToast(cleared ? t('sessionCleared') : t('sessionEnded'))
  }, [resetTo, t])

  const onAnalysed = useCallback((session: OpenSession) => {
    setStack((s) => [...s.filter((r) => r.name !== 'processing' && r.name !== 'import'), { name: 'recording', session }])
  }, [])

  const onFlagged = useCallback((lastLine: number) => {
    setStack((s) => {
      const top = s[s.length - 1]
      return top.name === 'session' ? [...s.slice(0, -1), { name: 'warning', id: top.id, lastLine }] : s
    })
  }, [])

  // Android hardware back button and app lifecycle.
  const routeRef = useRef(route)
  const stackLen = useRef(stack.length)
  useLayoutEffect(() => { routeRef.current = route; stackLen.current = stack.length })
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const subs = [
      CapApp.addListener('backButton', () => {
        if (runBackHandlers()) return
        const r = routeRef.current
        if (r.name === 'session' || r.name === 'warning') endSession()
        else if (r.name === 'recording') endRecording(false)
        else if (stackLen.current > 1) pop()
        else CapApp.exitApp()
      }),
      // Never keep speaking or listening in the background.
      CapApp.addListener('pause', () => { stopSpeaking(); stopCommandRecognition() }),
    ]
    return () => { subs.forEach((p) => p.then((s) => s.remove())) }
  }, [endSession, endRecording, pop])

  const scenario = 'id' in route ? SCENARIOS.find((s) => s.id === route.id)! : null
  const toSettings = () => push({ name: 'settings' })

  return (
    <>
      {route.name === 'setup' && <Setup onDone={() => resetTo({ name: 'home' })} />}
      {route.name === 'home' && <Home onStart={() => push({ name: 'scenarios' })} onImport={() => push({ name: 'import' })} onSettings={toSettings} />}
      {route.name === 'scenarios' && (
        <Scenarios
          onBack={pop}
          onPick={(id) => push({ name: 'session', id, run: Date.now() })}
          onChangeLanguage={toSettings}
          onSample={(sample) => push({ name: 'import', sample })}
          onImport={() => push({ name: 'import' })}
        />
      )}
      {route.name === 'session' && scenario && <Session key={route.run} scenario={scenario} onStop={endSession} onFlagged={onFlagged} />}
      {route.name === 'warning' && scenario && (
        <Warning scenario={scenario} lastLine={route.lastLine} onStop={endSession} onChangeLanguage={toSettings} />
      )}
      {route.name === 'import' && (
        <AudioSelect sample={route.sample} onBack={pop} onAnalyse={(source, language) => push({ name: 'processing', source, language, run: Date.now() })} />
      )}
      {route.name === 'processing' && (
        <Processing key={route.run} source={route.source} language={route.language} onDone={onAnalysed} onCancel={() => { pop(); setToast(t('analysisCancelled')) }} />
      )}
      {route.name === 'recording' && (
        <RecordedSession key={route.session.id} session={route.session} onEnd={endRecording} onChangeLanguage={toSettings} />
      )}
      {route.name === 'settings' && (
        <Settings
          onBack={pop}
          onSystemStatus={() => push({ name: 'status' })}
          onResetAll={() => resetTo({ name: 'setup' })}
          // Drop any session or warning state still held in navigation history.
          onClearTemp={() => setStack((s) => {
            // Recorded sessions also hold audio on the backend: delete it there too.
            for (const r of s) if (r.name === 'recording') void api.remove(r.session.id, r.session.token)
            return s.filter((r) => !['session', 'warning', 'processing', 'recording'].includes(r.name))
          })}
        />
      )}

      {route.name === 'status' && (
        <SystemStatus onBack={pop} session={
          stack.some((r) => r.name === 'recording') ? 'open' : stack.some((r) => r.name === 'processing') ? 'processing' : 'none'} />
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-4">
        {toast && (
          <p className="cc-enter flex items-center gap-2 rounded-2xl bg-ink px-5 py-3 font-medium text-white shadow-lift">
            <CheckCircle2 aria-hidden className="size-5 shrink-0 text-teal-soft" />{toast}
          </p>
        )}
      </div>
    </>
  )
}

export default function App() {
  return <PrefsProvider><Router /></PrefsProvider>
}
