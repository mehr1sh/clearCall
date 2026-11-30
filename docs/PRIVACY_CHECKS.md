# Privacy checks: what is deleted, when, and how it was tested

ClearCall keeps a recording, its transcript and its analysis only for the length of a session. This page lists what the server stores, every way it is deleted, and the automated test for each one.

## What a session stores

Each session has one isolated directory, `SESSION_TMP_DIR/<session id>/` (mode 0700). The default is `$TMPDIR/clearcall-sessions`.

| Item | Where | Notes |
|---|---|---|
| Uploaded recording (original bytes) | session dir | Kept so the user can play it back during the session |
| Normalised audio (`asr-mono.wav`, `asr-ch*.wav`) | session dir | 16 kHz PCM for the models |
| Transcript, classifications, evidence, warnings (`AnalysisResult`) | server memory (`Session.result`) | Never written to disk for uploads |
| Session token | server memory | Required by every session endpoint |
| Model-processing artifacts | model service memory | The API sends audio and text to the local model service over HTTP. The service returns results and keeps no per-session files |

Exception: the **demo cache** (`DEMO_CACHE=1`) writes results to `.cache/analysis/<sha>.json`, and only for bundled demo samples (`allowCache`), never for uploads. It is off by default.

## When it is deleted

| Trigger | Mechanism | Removes |
|---|---|---|
| Explicit end session | `DELETE /api/sessions/:id` → `deleteSession` | session dir (recursive) and the in-memory session, result and token |
| User cancel during processing | the same DELETE while the pipeline runs | session dir and session. The abandoned pipeline does not recreate the dir (tested), though see the open issue below |
| Browser refresh / page close | the frontend `pagehide` handler sends `fetch(DELETE, { keepalive: true })` with the token header. `?token=` also works for clients that cannot set headers | same as explicit delete. Browsers do not guarantee this fires, so idle expiry is the reliable backstop |
| Idle timeout | the reaper (`reap()`, every 60 s in `server/index.ts`) deletes sessions not touched for `SESSION_TTL_MINUTES` (default 30) | same as explicit delete. Any authenticated request renews the TTL. The effective expiry is between TTL and TTL + 60 s |
| Backend shutdown | SIGINT/SIGTERM → `deleteAll()` | every live session |
| Backend startup (after a crash or kill -9) | `initTmpRoot()` removes and recreates `SESSION_TMP_DIR` | everything left from a previous run |
| Rejected upload | the route's catch → `deleteSession` | the partial upload |

## Logs

- Fastify request logging is **off**, because URLs can carry `?token=`.
- The only pipeline log line is `[session <first 8 chars of id>] pipeline error: <message, max 200 chars>`. It never includes transcript text or audio.

## How it was tested

`server/cleanup.test.ts` runs the real API through Fastify `inject`, with a fake model service, and inspects the session directories on disk. It was run with `npx vitest run server/cleanup.test.ts`: 10/10 passed, and three more consecutive runs also passed.

| Spec case | Test |
|---|---|
| Delete session | explicit DELETE: the dir holds files during the session and is gone afterwards. Results, audio and status then return 404 |
| Refresh / page close | a keepalive-style DELETE with the token header, and a DELETE with `?token=`. A wrong token deletes nothing and reveals nothing (404) |
| Cancel upload / processing | the fake `/transcribe` is held open, so the pipeline is mid-ASR after normalisation wrote files. The test sends DELETE, then lets the model call finish and waits 500 ms. The dir is gone, it is not recreated, and status returns 404 |
| Idle expiration | `SESSION_TTL_MINUTES=0.001` (60 ms). An untouched session is removed by `reap()`, and a session inside its TTL is kept |
| Backend restart cleanup | leftover dirs and files under `SESSION_TMP_DIR` (a fake crashed session holding audio and a transcript) are removed by `initTmpRoot()`. `deleteAll()` (shutdown) leaves the root empty |
| Invalid upload | a text file posted as `.mp3` leaves no session dir |
| No content in logs | `console.*` and `process.stdout.write` are captured for the whole file. No transcript word, no `RIFF`/`WAVEfmt` audio header appears |

Not covered by automated tests: the 60 s reaper interval in `main()` (the tests call `reap()` directly), and whether a real browser actually delivers the `pagehide` request. That last point is why server-side expiry is the guarantee.

## Open issue found by the tests

After a cancel mid-processing, the abandoned pipeline still calls the model service: the test observed one `/classify` call after the DELETE. No file is written and no result is kept, because the session no longer exists. The GPU work is wasted, though, and the transcript text is still sent to the local classifier after the user cancelled. Proposed fix (server owner): give each `Session` an `AbortController`, abort it in `deleteSession`, pass its `signal` to the `ml-client` fetches and FFmpeg spawns, and have `runPipeline` check `signal.aborted` between stages.
