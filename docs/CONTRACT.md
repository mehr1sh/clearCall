# ClearCall shared contract (v2.0.0)

The TypeScript source of truth is [src/analysis/types.ts](../src/analysis/types.ts). Its runtime validators live in [src/analysis/schema.ts](../src/analysis/schema.ts) (zod). The API validates ML-service responses on the way in and the `AnalysisResult` on the way out. Python services validate requests with pydantic.

Changing anything below requires bumping `CONTRACT_VERSION`.

## Naming used against the illustrative spec

| Spec name | Contract name |
|---|---|
| `credential_request` category | `credential` (existing `Category`; i18n keys unchanged) |
| `remote_access` | `remoteAccess` |
| `quote` | `AudioEvidence.text` (exact transcript) |
| `source: "yama"` | `source: "model"` (`"keyword+model"` when both agree; `"rule"` for a policy combination) |
| `HIGH` / `CAUTION` / `NONE` | `'high'` / `'caution'` / `'none'` (`RiskLevel`) |
| `Word.text` / `startSeconds` | `Word.word` / `start` / `end` (unchanged from v1) |

ASR word confidence is not provided: SraVaani does not return a usable per-word confidence, so the field is omitted, not faked.

## Speakers

- `speakerId` is anonymous: `SPEAKER_00`, `SPEAKER_01`… from pyannote, or `CHANNEL_0` / `CHANNEL_1` from separate stereo legs. It is never a stable identity.
- `speakerRole` is `unknown` unless `roleSource` is one of:
  - `dataset_annotation`: the manifest says which speaker is the caller **and** the alignment to that annotation was made.
  - `user_selected`: the user chose, via `POST /api/sessions/:id/speakers`.
  - `channel_mapping`: an explicit, configured channel convention (off by default).
- A segment's `speakerId` is `null` when no speaker covers at least 50 % of its words. A word's `speakerId` is `null` when it is in overlapped speech or less than 50 % of it overlaps any single speaker turn.

## ML service (Python, port 8001): `asr/app.py`

| Endpoint | Request | Response |
|---|---|---|
| `GET /health` | — | `{asr, classifier, cuda}`; `classifier.schemaVersion` |
| `POST /transcribe` | multipart `file`: 16 kHz PCM WAV, mono | `{text, words:[{word,start,end}], chunks:[{start,end}], device, elapsedMs, timestampSource}` (unchanged) |
| `POST /classify` | `{items:[{id,text}], signals?: string[], axes?: string[]}` | `{results:[{id, scores:{<signal>:P(yes)}, intents?:{<axis>:{choice, probabilities, confidence}}}], device, elapsedMs, decisions, truncated, schemaVersion}` |

`axes` are the names of the choice questions (`requested_action`, `pressure_tactic`, `claimed_identity`, `verification_behaviour`, `recipient_response`). When omitted, the server asks the default axes (all except `recipient_response`). `recipient_response` is asked only for items the caller marks as recipient text.

## Diarization service (Python, port 8002, optional): `diarization/app.py`

| Endpoint | Request | Response |
|---|---|---|
| `GET /health` | — | `{model, device, loaded, error}` |
| `POST /diarize` | multipart `file`: 16 kHz mono PCM WAV; optional form fields `num_speakers`, `min_speakers`, `max_speakers` | `{turns:[{speakerId,start,end}], exclusiveTurns:[{speakerId,start,end}], overlaps:[{start,end,speakerIds}], speakers:[string], device, elapsedMs, peakVramMB}` |

The API treats any failure (refused connection, timeout, 4xx/5xx, out of memory) as `diarization.status = 'unavailable' | 'failed'` and continues with unknown speakers.

## Alignment (TypeScript): `server/speakers/alignment.ts`

`alignWords(words, exclusiveTurns, overlaps, opts) → words with speakerId`, and `attributeSegments(segments, …) → segments with speakerId/attributionConfidence`. These are pure functions.

## Risk evidence and warnings

- `AnalysisResult.evidence` lists every evidence item in time order with `id`, `polarity` and speaker fields. Only `polarity: 'positive'` counts towards risk.
- `AnalysisWarning.evidenceIds` references `AnalysisResult.evidence`; `AnalysisWarning.evidence` repeats the first item per category for display.
- `AnalysisWarning.attribution` is `caller` only if every positive evidence item behind it comes from a speaker whose role is `caller`.
- `AnalysisResult.policy = {version, thresholds}` records the risk-policy version and every threshold used.
- Evidence from a speaker whose role is `recipient` is kept with `polarity: 'quoted'`: it is never counted as a caller's request.
- Model-service intents are validated with zod. A result missing any of the four default axes is treated as having no intents, and the policy then falls back to the yes/no signals.

## Ownership (refinement round, v2)

| Area | Owner |
|---|---|
| `src/analysis/types.ts`, `schema.ts`, `server/pipeline.ts`, `server/ml-client.ts`, `server/config.ts`, `server/api/**`, `asr/app.py`, docker, Git | lead |
| `asr/` (except `app.py`), `server/audio/**`, ASR benchmark scripts | agent 1 (audio and ASR) |
| `intelligence/`, `src/engine/`, `server/detection/` | agent 2 (intelligence and policy) |
| `diarization/`, `server/speakers/` | agent 3 (diarization) |
| `evaluation/`, `datasets/*.json`, `scripts/evaluate.ts`, `scripts/make_*` | agent 4 (evaluation) |
| `src/screens/`, `src/components/`, `src/index.css`, `src/App.tsx`, `src/i18n/locales/` | agent 5 (UI) |
