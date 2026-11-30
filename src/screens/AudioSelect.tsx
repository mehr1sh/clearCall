import { useEffect, useRef, useState } from 'react'
import { FileAudio, ShieldCheck, Upload, Play, Info, AlertTriangle } from 'lucide-react'
import { usePrefs } from '../state/prefs'
import { LANGUAGES, type Lang } from '../i18n'
import type { SampleInfo } from '../analysis/types'
import { api } from '../lib/api'
import { Button, Card, Screen } from '../components/ui'
import { MAX_UPLOAD_MB, backendHost, checkAudioFile, errorKey, formatDuration, formatSize } from '../lib/format'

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
  const [fileError, setFileError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Local preview only: the file stays in the browser until the user confirms. A bundled sample is
  // previewed from the local backend.
  useEffect(() => {
    if (sample) {
      setUrl(api.sampleAudioUrl(sample.id))
      return
    }
    if (!file) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file, sample])

  const name = sample ? sample.filename : file?.name
  const size = sample ? sample.sizeBytes : file?.size
  const ready = Boolean(sample || file)

  return (
    <Screen onBack={onBack} backLabel={t('back')} title={sample ? sample.title : t('importAudio')}>
      {!sample && (
        <>
          <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" aria-label={t('chooseFile')} data-testid="file-input"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              // Reject obviously invalid files before anything is uploaded (the server re-checks).
              const bad = checkAudioFile(f)
              if (bad) { setFile(null); setUrl(null); setFileError(t(errorKey(bad), { mb: String(MAX_UPLOAD_MB) })); return }
              setFileError(null); setFile(f); setDuration(0)
            }} />
          <Button variant={file ? 'secondary' : 'primary'} icon={Upload} onClick={() => inputRef.current?.click()} className="w-full">
            {file ? t('changeFile') : t('chooseFile')}
          </Button>
          {fileError && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl border border-danger-line bg-danger-soft p-4 text-danger-ink">
              <AlertTriangle aria-hidden className="mt-1 size-5 shrink-0" /><span>{fileError}</span>
            </p>
          )}
          {!file && !fileError && <p className="text-center text-ink-soft">{t('importAudioBody')}</p>}
          <p className="text-center text-sm text-ink-soft">{t('supportedFormats')}</p>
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
        <section className="px-1" aria-labelledby="consent-h">
          <h2 id="consent-h" className="flex items-center gap-2 text-lg font-bold"><ShieldCheck aria-hidden className="size-5 text-teal" />{t('consentTitle')}</h2>
          <p className="mt-2 text-ink-soft">{t('consentBody', { host: backendHost() })}</p>
        </section>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <Button size="lg" icon={Play} disabled={!ready} className="w-full"
          onClick={() => onAnalyse(sample ? { kind: 'sample', sample } : { kind: 'file', file: file! }, language === 'auto' ? null : language)}>
          {t('analyseRecording')}
        </Button>
        <p className="flex items-start justify-center gap-2 text-center text-sm text-ink-soft"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{t('recordingNote')}</p>
      </div>
    </Screen>
  )
}
