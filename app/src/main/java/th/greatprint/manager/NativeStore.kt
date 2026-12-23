package th.greatprint.manager

import android.webkit.WebView
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import org.json.JSONTokener
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlin.coroutines.Continuation
import kotlin.coroutines.resume

/** Translation bundle and preferences fetched from the live WebView. */
data class I18nBundle(val lang: String, val strings: Map<String, String>) {
    fun text(key: String): String = strings[key] ?: key
}

data class UiState(val theme: String, val lang: String, val customerMode: Boolean)

/**
 * Async access to window.GreatPrintNativeStore inside the WebView. The web app
 * keeps IndexedDB as its single source of truth; the shell only reads the
 * current language/theme and drives page selection.
 */
object NativeStore {
    private const val STORE = "GreatPrintNativeStore"
    private const val BRIDGE = "GreatPrintBridge"
    private const val TIMEOUT_MS = 10_000L

    private val nextCallbackId = AtomicLong(1L)
    private val pending = ConcurrentHashMap<Long, Continuation<Result<String>>>()

    /** Resumes a suspended call when the WebView reports a resolved Promise. */
    fun complete(callbackId: Long, json: String) {
        val continuation = pending.remove(callbackId) ?: return
        val result = runCatching {
            val value = JSONTokener(json).nextValue()
            if (value is JSONObject) {
                val error = value.optString("error").orEmpty()
                if (error.isNotEmpty() || value.optBoolean("ok", true) == false) {
                    Result.failure<String>(IllegalStateException(error.ifEmpty { "NativeStore call failed" }))
                } else {
                    Result.success(json)
                }
            } else {
                Result.success(json)
            }
        }.getOrElse { Result.failure(it) }
        continuation.resume(result)
    }

    /** Resumes a suspended call when the WebView reports a rejected Promise. */
    fun fail(callbackId: Long, message: String) {
        pending.remove(callbackId)?.resume(Result.failure(IllegalStateException(message)))
    }

    /** Drops pending calls when the host Activity is destroyed. */
    fun cancelAll() {
        pending.values.forEach { continuation ->
            runCatching { continuation.resume(Result.failure(IllegalStateException("Bridge closed"))) }
        }
        pending.clear()
    }

    suspend fun getI18n(webView: WebView): I18nBundle =
        parse(webView, "$STORE.getI18nJson()") { json ->
            val map = mutableMapOf<String, String>()
            json.optJSONObject("strings")?.let { strings ->
                for (key in strings.keys()) map[key] = strings.optString(key)
            }
            I18nBundle(json.optString("lang", "en"), map)
        }

    suspend fun getUiState(webView: WebView): UiState =
        parse(webView, "$STORE.getUiStateJson()") { json ->
            UiState(
                theme = json.optString("theme", "auto"),
                lang = json.optString("lang", "en"),
                customerMode = json.optBoolean("customerMode", false),
            )
        }

    suspend fun setView(webView: WebView, view: String) {
        invoke(webView, "$STORE.setView(${JSONObject.quote(view)})")
    }

    /**
     * evaluateJavascript only returns a synchronous value, so a Promise returned by
     * the web store is delivered back through @JavascriptInterface callbacks instead.
     */
    private suspend fun call(webView: WebView, expression: String): Result<String> =
        withTimeout(TIMEOUT_MS) {
            suspendCancellableCoroutine { continuation ->
                val callbackId = nextCallbackId.getAndIncrement()
                pending[callbackId] = continuation
                continuation.invokeOnCancellation { pending.remove(callbackId) }
                val script = """
                    (function() {
                        var id = $callbackId;
                        var bridge = window.$BRIDGE;
                        if (!bridge || !bridge.onStoreResult) return;
                        function reportError(error) {
                            bridge.onStoreError(id, String(error && error.message || error));
                        }
                        try {
                            Promise.resolve($expression).then(
                                function(value) {
                                    bridge.onStoreResult(id, value == null ? '' : String(value));
                                },
                                reportError
                            );
                        } catch (error) {
                            reportError(error);
                        }
                    })()
                """.trimIndent()
                webView.post { webView.evaluateJavascript(script, null) }
            }
        }

    private suspend fun invoke(webView: WebView, expression: String) {
        call(webView, expression).exceptionOrNull()?.let { throw it }
    }

    private suspend fun <T> parse(
        webView: WebView,
        expression: String,
        transform: (JSONObject) -> T,
    ): T {
        val raw = call(webView, expression).getOrThrow()
        return transform(JSONObject(raw))
    }
}
