import { useEffect, useRef, useState } from 'react'
import { FileAudio, ShieldCheck, Upload, Play, Info, ServerCog } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { LANGUAGES, type Lang } from '../i18n'
import type { SampleInfo } from '../analysis/types'
import { API_BASE } from '../lib/api'
import { Button, Card, Screen } from '../components/ui'
import { backendHost, formatDuration, formatSize } from '../lib/format'

export type AnalysisSource = { kind: 'file'; file: File } | { kind: 'sample'; sample: SampleInfo }

const ACCEPT = '.wav,.mp3,.m4a,.aac,.flac,.ogg,audio/*'

export function AudioSelect({ sample, onBack, onAnalyse }: {
  sample?: SampleInfo
  onBack: () => void
  onAnalyse: (src: AnalysisSource, language: Lang | null) => void
}) {
  const { t } = usePrefs()
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [duration, setDuration] = useState<number>(sample?.durationSeconds ?? 0)
  const [language, setLanguage] = useState<Lang | 'auto'>('auto')
  const inputRef = useRef<HTMLInputElement>(null)

  // Local preview only: the file stays in the browser until the user confirms.
  useEffect(() => {
    if (!file) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])

  const name = sample ? sample.filename : file?.name
  const size = sample ? sample.sizeBytes : file?.size
  const ready = Boolean(sample || file)

  return (
    <Screen onBack={onBack} backLabel={t('back')} title={sample ? sample.title : t('importAudio')}>
      {!sample && (
        <>
          <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" aria-label={t('chooseFile')} data-testid="file-input"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setDuration(0) } }} />
          <Button variant={file ? 'secondary' : 'primary'} icon={Upload} onClick={() => inputRef.current?.click()} className="w-full">
            {file ? t('changeFile') : t('chooseFile')}
          </Button>
          {!file && <p className="text-center text-ink-soft">{t('importAudioBody')}</p>}
        </>
      )}

      {ready && (
        <Card>
          <div className="flex items-start gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal"><FileAudio aria-hidden className="size-7" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">{name}</p>
              <p className="mt-1 text-ink-soft">{t('fileDetails', { size: formatSize(size ?? 0), duration: formatDuration(duration) })}</p>
            </div>
          </div>
          {url && (
            <audio controls src={url} className="mt-4 w-full" onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} aria-label={name}>
              <track kind="captions" />
            </audio>
          )}
        </Card>
      )}

      {ready && (
        <label className="block">
          <span className="mb-1.5 block text-lg font-semibold">{t('audioLanguage')}</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Lang | 'auto')}
            className="min-h-[3.5rem] w-full rounded-2xl border-2 border-line bg-surface px-4 text-base outline-none focus:border-teal"
          >
            <option value="auto">{t('languageAuto')}</option>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
          </select>
        </label>
      )}

      {ready && (
        <section className="rounded-3xl border border-line bg-surface p-5 shadow-card" aria-labelledby="consent-h">
          <h2 id="consent-h" className="flex items-center gap-2 text-lg font-bold"><ShieldCheck aria-hidden className="size-5 text-teal" />{t('consentTitle')}</h2>
          <p className="mt-2 text-ink-soft">{t('consentBody', { host: backendHost() })}</p>
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-soft"><ServerCog aria-hidden className="size-4 shrink-0" /><span className="[overflow-wrap:anywhere]">{API_BASE}</span></p>
        </section>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <Button size="lg" icon={Play} disabled={!ready} className="w-full"
          onClick={() => onAnalyse(sample ? { kind: 'sample', sample } : { kind: 'file', file: file! }, language === 'auto' ? null : language)}>
          {t('analyseRecording')}
        </Button>
        <Button variant="ghost" onClick={onBack}>{t('cancel')}</Button>
        <p className="flex items-start justify-center gap-2 text-center text-sm text-ink-soft"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{t('recordingNote')}</p>
      </div>
    </Screen>
  )
}
