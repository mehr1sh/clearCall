package `in`.clearcall.app

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Native speech for ClearCall.
 *
 * - Spoken output uses Android TextToSpeech with an offline voice for the exact requested language.
 *   If none is installed we report "no-voice" and the UI shows the text; we never switch language.
 * - Short voice commands use the on-device SpeechRecognizer only (API 31+). There is no fallback
 *   to network recognition: if on-device recognition is missing, we report "unavailable".
 * - The microphone is used for a single command, then the recogniser is destroyed. Nothing is stored.
 */
@CapacitorPlugin(
    name = "ClearCallSpeech",
    permissions = [Permission(alias = "microphone", strings = [Manifest.permission.RECORD_AUDIO])],
)
class ClearCallSpeechPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var ttsFailed = false
    private val pendingInit = mutableListOf<() -> Unit>()
    private val speakCalls = ConcurrentHashMap<String, PluginCall>()

    private var recognizer: SpeechRecognizer? = null
    private var recognitionCall: PluginCall? = null
    private val recognitionTimeout = Runnable { finishRecognition(result("no-match")) }

    override fun load() {
        tts = TextToSpeech(context) { status ->
            main.post {
                ttsReady = status == TextToSpeech.SUCCESS
                ttsFailed = !ttsReady
                tts?.setOnUtteranceProgressListener(progressListener)
                pendingInit.forEach { it() }
                pendingInit.clear()
            }
        }
    }

    private fun whenTtsReady(block: () -> Unit) {
        main.post { if (ttsReady || ttsFailed) block() else pendingInit.add(block) }
    }

    private val progressListener = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String) {}
        override fun onDone(utteranceId: String) {
            speakCalls.remove(utteranceId)?.resolve(JSObject().put("spoken", true))
        }
        @Suppress("OVERRIDE_DEPRECATION") // Still required as the abstract callback on older APIs.
        override fun onError(utteranceId: String) {
            speakCalls.remove(utteranceId)?.resolve(spokenFalse("error"))
        }
        override fun onError(utteranceId: String, errorCode: Int) {
            speakCalls.remove(utteranceId)?.resolve(spokenFalse("error"))
        }
        override fun onStop(utteranceId: String, interrupted: Boolean) {
            speakCalls.remove(utteranceId)?.resolve(spokenFalse("stopped"))
        }
    }

    private fun spokenFalse(reason: String) = JSObject().put("spoken", false).put("reason", reason)

    private fun localeOf(tag: String?): Locale = Locale.forLanguageTag(tag ?: "en-IN")

    /** An installed, offline voice whose language matches exactly (country may differ). */
    private fun offlineVoice(locale: Locale): Voice? {
        val engine = tts ?: return null
        val voices = try { engine.voices } catch (_: Exception) { null } ?: return null
        val candidates = voices.filter {
            it.locale.language == locale.language &&
                !it.isNetworkConnectionRequired &&
                !it.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
        }
        return candidates.firstOrNull { it.locale.country == locale.country } ?: candidates.firstOrNull()
    }

    @PluginMethod
    fun speak(call: PluginCall) {
        val text = call.getString("text").orEmpty()
        val locale = localeOf(call.getString("language"))
        val rate = (call.getFloat("rate") ?: 1f).coerceIn(0.5f, 2f)
        whenTtsReady {
            val engine = tts
            if (!ttsReady || engine == null) return@whenTtsReady call.resolve(spokenFalse("unsupported"))
            val voice = offlineVoice(locale) ?: return@whenTtsReady call.resolve(spokenFalse("no-voice"))
            stopAllSpeech()
            engine.voice = voice
            engine.setSpeechRate(rate)
            val id = UUID.randomUUID().toString()
            speakCalls[id] = call
            if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), id) != TextToSpeech.SUCCESS) {
                speakCalls.remove(id)
                call.resolve(spokenFalse("error"))
            }
        }
    }

    private fun stopAllSpeech() {
        tts?.stop()
        speakCalls.keys.toList().forEach { speakCalls.remove(it)?.resolve(spokenFalse("stopped")) }
    }

    @PluginMethod
    fun stopSpeaking(call: PluginCall) {
        main.post { stopAllSpeech(); call.resolve() }
    }

    // ---- Command recognition -------------------------------------------------------------

    private fun onDeviceAvailable(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

    private fun result(status: String, reason: String? = null) =
        JSObject().put("status", status).apply { if (reason != null) put("reason", reason) }

    @PluginMethod
    fun startCommandRecognition(call: PluginCall) {
        if (!onDeviceAvailable()) return call.resolve(result("unavailable", "on-device-unavailable"))
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            // Only asked when the user presses the microphone button.
            requestPermissionForAlias("microphone", call, "onMicPermission")
            return
        }
        beginRecognition(call)
    }

    @PermissionCallback
    private fun onMicPermission(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) beginRecognition(call)
        else call.resolve(result("denied"))
    }

    private fun beginRecognition(call: PluginCall) {
        main.post {
            if (recognitionCall != null) return@post call.resolve(result("busy"))
            stopAllSpeech()
            val tag = call.getString("language") ?: "en-IN"
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            val rec = try {
                SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            } catch (e: Exception) {
                return@post call.resolve(result("unavailable", "on-device-unavailable"))
            }
            recognizer = rec
            recognitionCall = call
            rec.setRecognitionListener(listener)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // Confirm the on-device model for this language is installed before opening the mic.
                rec.checkRecognitionSupport(intent, context.mainExecutor, object : RecognitionSupportCallback {
                    override fun onSupportResult(support: RecognitionSupport) {
                        val installed = support.installedOnDeviceLanguages.any { localeOf(it).language == localeOf(tag).language }
                        if (installed) startListening(rec, intent)
                        else finishRecognition(result("unavailable", "language-not-installed"))
                    }
                    override fun onError(error: Int) = finishRecognition(result("unavailable", "language-check-failed"))
                })
            } else {
                startListening(rec, intent)
            }
        }
    }

    private fun startListening(rec: SpeechRecognizer, intent: Intent) {
        try {
            rec.startListening(intent)
            main.postDelayed(recognitionTimeout, 10_000)
        } catch (e: Exception) {
            finishRecognition(result("error", e.javaClass.simpleName))
        }
    }

    /** Resolve the pending call and always release the recogniser and microphone. */
    private fun finishRecognition(res: JSObject) {
        main.post {
            main.removeCallbacks(recognitionTimeout)
            recognizer?.let { try { it.cancel(); it.destroy() } catch (_: Exception) {} }
            recognizer = null
            recognitionCall?.resolve(res)
            recognitionCall = null
        }
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}

        override fun onResults(results: Bundle?) {
            val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty()
            val scores = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
            if (texts.isEmpty()) return finishRecognition(result("no-match"))
            val alts = JSArray().apply { texts.forEach { put(it) } }
            val conf = JSArray().apply { scores?.forEach { put(it.toDouble()) } }
            finishRecognition(result("ok").put("alternatives", alts).put("confidences", conf))
        }

        override fun onError(error: Int) {
            finishRecognition(
                when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> result("no-match")
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> result("denied")
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> result("busy")
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
                        result("unavailable", "language-not-installed")
                    // Network errors cannot normally occur on-device; treat as unavailable, never retry online.
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER ->
                        result("unavailable", "requires-network")
                    else -> result("error", "code-$error")
                },
            )
        }
    }

    @PluginMethod
    fun stopCommandRecognition(call: PluginCall) {
        finishRecognition(result("cancelled"))
        call.resolve()
    }

    // ---- Capabilities ----------------------------------------------------------------------

    @PluginMethod
    fun getSpeechCapabilities(call: PluginCall) {
        val locale = localeOf(call.getString("language"))
        whenTtsReady {
            val mic = when (getPermissionState("microphone")) {
                PermissionState.GRANTED -> "granted"
                PermissionState.DENIED -> "denied"
                else -> "prompt"
            }
            call.resolve(
                JSObject()
                    .put("tts", ttsReady)
                    .put("ttsVoiceForLanguage", ttsReady && offlineVoice(locale) != null)
                    .put("recognition", onDeviceAvailable())
                    .put("microphone", mic),
            )
        }
    }

    @PluginMethod
    fun getAvailableLanguages(call: PluginCall) {
        whenTtsReady {
            val voices = try { tts?.voices } catch (_: Exception) { null }.orEmpty()
            val langs = voices
                .filter { !it.isNetworkConnectionRequired && !it.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) }
                .map { it.locale.toLanguageTag() }
                .distinct()
                .sorted()
            call.resolve(JSObject().put("tts", JSArray(langs)).put("recognition", JSArray()))
        }
    }

    // ---- Trusted contact -------------------------------------------------------------------

    @PluginMethod
    fun dial(call: PluginCall) {
        val number = call.getString("number").orEmpty().filter { it.isDigit() || it == '+' }
        if (number.isEmpty()) return call.reject("No number")
        // ACTION_DIAL only opens the dialler; the user must press call. No CALL_PHONE permission.
        val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$number")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (e: ActivityNotFoundException) {
            call.reject("No dialler available")
        }
    }

    // ---- Lifecycle -------------------------------------------------------------------------

    /** Never keep speaking or listening when the app leaves the foreground. */
    override fun handleOnPause() {
        super.handleOnPause()
        main.post { stopAllSpeech() }
        finishRecognition(result("cancelled"))
    }

    override fun handleOnDestroy() {
        finishRecognition(result("cancelled"))
        main.post {
            stopAllSpeech()
            tts?.shutdown()
            tts = null
        }
        super.handleOnDestroy()
    }
}
