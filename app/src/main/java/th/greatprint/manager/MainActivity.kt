package th.greatprint.manager

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.ViewGroup
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.luminance
import androidx.core.graphics.drawable.toDrawable
import androidx.core.graphics.toColorInt
import androidx.core.view.WindowCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import org.json.JSONObject
import top.yukonga.miuix.kmp.theme.ColorSchemeMode
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.theme.ThemeController
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.Locale

/**
 * Hosts the bundled React/Vite app inside a WebView while the Miuix Compose
 * shell takes over navigation and migrated pages one by one. Assets are served
 * from a stable virtual HTTPS origin so IndexedDB persists across restarts.
 */
class MainActivity : ComponentActivity() {
    private var webView: WebView? = null
    private var bridgeReady by mutableStateOf(false)
    private var destination by mutableStateOf(Destination.DASHBOARD)
    private var dropdownRequest by mutableStateOf<NativeDropdownRequest?>(null)
    private var dropdownVisible by mutableStateOf(false)
    private var dialogRequest by mutableStateOf<NativeDialogRequest?>(null)
    private var dialogVisible by mutableStateOf(false)
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    // Picks the JSON file for <input type="file"> requests from the web UI.
    private val openFileLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            val callback = fileChooserCallback
            fileChooserCallback = null
            val result: Array<Uri>? = uri?.let { arrayOf(it) }
            callback?.onReceiveValue(result)
        }
    private var uiState by mutableStateOf(UiState("auto", "en", false))
    private var i18n by mutableStateOf(
        I18nBundle(
            "en",
            mapOf(
                "nav.dashboard" to "Dashboard",
                "nav.new" to "Add",
                "nav.customers" to "Customers",
                "nav.orders" to "Orders",
                "nav.settings" to "Settings",
            ),
        )
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Thread.getDefaultUncaughtExceptionHandler() !is CrashHandler) {
            Thread.setDefaultUncaughtExceptionHandler(CrashHandler(applicationContext))
        }
        // Edge-to-edge is enforced on Android 15+; the shell consumes system
        // bar insets through Scaffold so the WebView clears the status bar.
        enableEdgeToEdge()
        window.setBackgroundDrawable(Color.TRANSPARENT.toDrawable())

        val view = WebView(this).also { webView = it }
        configureWebView(view)
        registerBackNavigation(view)

        val restored = savedInstanceState != null &&
            runCatching { view.restoreState(savedInstanceState) }.isSuccess
        if (!restored) {
            view.loadUrl(START_URL)
        }

        setContent {
            val themeMode = remember(uiState.theme) {
                when (uiState.theme) {
                    "light" -> ColorSchemeMode.Light
                    "dark" -> ColorSchemeMode.Dark
                    else -> ColorSchemeMode.System
                }
            }
            val controller = remember(themeMode) { ThemeController(themeMode) }
            MiuixTheme(controller = controller) {
                SyncSystemBars()
                AppShell(
                    webView = view,
                    window = window,
                    bridgeReady = bridgeReady,
                    destination = destination,
                    onDestinationChange = ::selectDestination,
                    i18n = i18n,
                    dropdownRequest = dropdownRequest,
                    dropdownVisible = dropdownVisible,
                    onDropdownResult = { id, value ->
                        if (dropdownRequest?.id == id) resolveDropdown(value)
                    },
                    dialogRequest = dialogRequest,
                    dialogVisible = dialogVisible,
                    onDialogResult = ::resolveDialog,
                    onDialogDismissFinished = ::onDialogDismissFinished,
                )
            }
        }
    }

    /** Keeps status/navigation bar icon contrast aligned with MiuixTheme. */
    @Composable
    private fun SyncSystemBars() {
        val dark = MiuixTheme.colorScheme.background.luminance() < 0.5f
        DisposableEffect(dark) {
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            controller.isAppearanceLightStatusBars = !dark
            controller.isAppearanceLightNavigationBars = !dark
            onDispose { }
        }
    }

    private fun selectDestination(next: Destination) {
        destination = next
        webView?.let { view ->
            lifecycleScope.launch {
                runCatching { NativeStore.setView(view, next.jsKey) }
                    .onFailure { Log.w(TAG, "Cannot sync WebView view", it) }
            }
        }
    }

    /** Resolves the active Miuix dropdown popup and reports the result to JS. */
    private fun resolveDropdown(selected: String?) {
        if (!dropdownVisible) return
        dropdownVisible = false
        val id = dropdownRequest?.id ?: return
        val idArg = JSONObject.quote(id)
        val valueArg = selected?.let { JSONObject.quote(it) } ?: "null"
        webView?.post {
            webView?.evaluateJavascript(
                "window.__GreatPrintDropdownResult && window.__GreatPrintDropdownResult($idArg, $valueArg)",
                null,
            )
        }
    }

    /** Resolves the active Miuix dialog and reports the result to JS. */
    private fun resolveDialog(result: String?) {
        if (!dialogVisible) return
        dialogVisible = false
        val id = dialogRequest?.id ?: return
        val idArg = JSONObject.quote(id)
        val resultArg = result?.let { JSONObject.quote(it) } ?: "null"
        webView?.post {
            webView?.evaluateJavascript(
                "window.__GreatPrintDialogResult && window.__GreatPrintDialogResult($idArg, $resultArg)",
                null,
            )
        }
    }

    /** Drops the dialog payload once its hide animation has finished. */
    private fun onDialogDismissFinished(id: String) {
        if (!dialogVisible && dialogRequest?.id == id) {
            dialogRequest = null
        }
    }

    private fun syncBridgeState() {
        val view = webView ?: return
        lifecycleScope.launch {
            runCatching {
                i18n = NativeStore.getI18n(view)
                uiState = NativeStore.getUiState(view)
            }.onFailure { Log.w(TAG, "Cannot sync native bridge state", it) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(view: WebView) {
        // Compose AndroidView does not assign LayoutParams to the hosted View.
        // WebView relies on them to report its full height; without this the
        // HTML viewport collapses to a single line.
        view.layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        view.setBackgroundColor(Color.TRANSPARENT)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // IndexedDB and localStorage
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            useWideViewPort = true
            loadWithOverviewMode = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = true
        }
        view.addJavascriptInterface(JsBridge(), BRIDGE_NAME)
        view.webViewClient = AssetWebViewClient()
        view.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: WebChromeClient.FileChooserParams?,
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                // The web input accepts ".json,application/json"; providers
                // report inconsistent MIME types, so keep valid types and fall
                // back to any file when the hint has none.
                val mimeTypes = fileChooserParams?.acceptTypes
                    ?.map { it.trim().lowercase(Locale.ROOT) }
                    ?.filter { it.contains('/') }
                    ?.distinct()
                    ?.ifEmpty { null }
                    ?: listOf("*/*")
                return runCatching {
                    openFileLauncher.launch(mimeTypes.toTypedArray())
                }.fold(
                    onSuccess = { true },
                    onFailure = {
                        fileChooserCallback = null
                        filePathCallback.onReceiveValue(null)
                        Log.w(TAG, "Cannot open file chooser", it)
                        false
                    },
                )
            }
        }
    }

    private fun registerBackNavigation(view: WebView) {
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    when {
                        dialogVisible -> resolveDialog(null)
                        dropdownVisible -> resolveDropdown(null)
                        destination == Destination.SETTINGS -> {
                            selectDestination(Destination.DASHBOARD)
                        }
                        view.canGoBack() -> view.goBack()
                        else -> {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                            isEnabled = true
                        }
                    }
                }
            }
        )
    }

    private inner class AssetWebViewClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(
            view: WebView,
            request: WebResourceRequest
        ): Boolean {
            val uri = request.url
            if (uri.scheme == "tel") {
                runCatching { startActivity(Intent(Intent.ACTION_DIAL, uri)) }
                    .onFailure { Log.w(TAG, "Cannot open dialer", it) }
                return true
            }
            return uri.host != HOST
        }

        override fun shouldInterceptRequest(
            view: WebView,
            request: WebResourceRequest
        ): WebResourceResponse? {
            val uri = request.url
            if (uri.host != HOST || uri.scheme != "https") return null
            if (request.method != "GET" && request.method != "HEAD") return null
            return loadAsset(uri.path)
        }
    }

    /** Maps a URL path (including /<lang> client routes) to an asset path. */
    private fun resolveAssetPath(rawPath: String?): String {
        val trimmed = trimSlashes(rawPath.orEmpty())
        return when {
            trimmed in LANG_PATHS -> "$ASSET_ROOT/index.html"
            trimmed.isEmpty() || trimmed.endsWith("/") -> "$ASSET_ROOT/$trimmed/index.html"
            else -> "$ASSET_ROOT/$trimmed"
        }
    }

    private fun loadAsset(rawPath: String?): WebResourceResponse {
        val trimmed = trimSlashes(rawPath.orEmpty())
        val assetPath = resolveAssetPath(rawPath)
        val assets = assets
        return runCatching { assets.open(assetPath) }
            .fold(
                onSuccess = { buildResponse(assetPath, it) },
                onFailure = {
                    if (!trimmed.contains(".")) {
                        runCatching {
                            buildResponse("$ASSET_ROOT/index.html", assets.open("$ASSET_ROOT/index.html"))
                        }.getOrElse { notFoundResponse() }
                    } else {
                        Log.w(TAG, "Asset not found: $assetPath")
                        notFoundResponse()
                    }
                }
            )
    }

    private fun buildResponse(assetPath: String, stream: InputStream): WebResourceResponse {
        val mime = MIME_TYPES[extensionOf(assetPath)] ?: "application/octet-stream"
        val encoding = if (isText(mime)) "utf-8" else null
        val headers = mapOf(
            "Cache-Control" to if (assetPath == "$ASSET_ROOT/index.html") "no-store" else "public, max-age=86400"
        )
        return WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
    }

    private fun notFoundResponse(): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView?.saveState(outState)
    }

    override fun onDestroy() {
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        NativeStore.cancelAll()
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    /** JavaScript API exposed as window.GreatPrintBridge. */
    private inner class JsBridge {
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun getPlatform(): String = "android"

        /** Theme appearance is now owned by MiuixTheme; kept for bridge compatibility. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun setChromeColor(@Suppress("UNUSED_PARAMETER") dark: Boolean) = Unit

        /** Called by the SPA once React and IndexedDB have finished loading. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun onReady() {
            runOnUiThread {
                bridgeReady = true
                syncBridgeState()
            }
        }

        /** Delivers the resolved value of an async window.GreatPrintNativeStore call. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun onStoreResult(callbackId: Long, json: String) {
            NativeStore.complete(callbackId, json)
        }

        /** Delivers a rejected window.GreatPrintNativeStore call. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun onStoreError(callbackId: Long, message: String) {
            Log.w(TAG, "NativeStore JS error: $message")
            NativeStore.fail(callbackId, message)
        }

        /** Called when the web UI changes theme or language on its own. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun onStateChanged() {
            runOnUiThread { syncBridgeState() }
        }

        /** Called when the web UI navigates, e.g. via the wide-screen sidebar. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun onViewChanged(view: String) {
            val next = Destination.fromJs(view) ?: return
            runOnUiThread { destination = next }
        }

        /** Shows a native Android Toast for web-originated notifications. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun showToast(message: String) {
            if (message.isBlank()) return
            runOnUiThread {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show()
            }
        }

        /** Called by web dialogs to open a native Miuix glass dialog. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun showDialog(id: String, payloadJson: String) {
            runOnUiThread {
                if (dialogVisible) resolveDialog(null)
                val request = NativeDialogRequest.parse(id, payloadJson) ?: return@runOnUiThread
                dialogRequest = request
                dialogVisible = true
            }
        }

        /** Called by web dropdowns to open a native Miuix popup menu. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun showDropdown(id: String, payloadJson: String) {
            runOnUiThread {
                if (dropdownVisible) resolveDropdown(null)
                val request = NativeDropdownRequest.parse(id, payloadJson) ?: return@runOnUiThread
                dropdownRequest = request
                dropdownVisible = true
            }
        }

        /** Opens the system print dialog for a base64 PNG receipt. */
        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun printReceipt(base64Png: String, jobName: String) {
            val name = jobName.ifBlank { "receipt" }
            runOnUiThread {
                val ok = runCatching {
                    ReceiptPrinter.print(this@MainActivity, base64Png, name)
                }.getOrElse { e ->
                    Log.e(TAG, "Failed to print $name", e)
                    false
                }
                if (!ok) {
                    Toast.makeText(
                        this@MainActivity,
                        "Print failed",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }

        @JavascriptInterface
        @Suppress("unused", "UNUSED")
        fun saveFile(base64: String, fileName: String, mimeType: String?) {
            val mime = mimeType ?: "application/octet-stream"
            try {
                val bytes = Base64.decode(base64, Base64.DEFAULT)
                writeToDownloads(fileName, mime, bytes)
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Saved to Downloads: $fileName",
                        Toast.LENGTH_LONG
                    ).show()
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to save $fileName", e)
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Save failed: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun writeToDownloads(fileName: String, mimeType: String, bytes: ByteArray) {
        val safeName = sanitizeName(fileName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/GreatPrint")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IOException("MediaStore insert returned null")
            try {
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    ?: throw IOException("Cannot open output stream")
            } finally {
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                contentResolver.update(uri, values, null, null)
            }
        } else {
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "GreatPrint"
            )
            if (!dir.exists() && !dir.mkdirs()) throw IOException("Cannot create Downloads/GreatPrint")
            FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
        }
    }

    companion object {
        private const val TAG = "GreatPrint"
        private const val HOST = "appassets.androidplatform.net"
        private const val ASSET_ROOT = "www"
        private const val BRIDGE_NAME = "GreatPrintBridge"
        private const val START_URL = "https://$HOST/index.html"
        private val LANG_PATHS = setOf("zh-CN", "zh-TW", "en", "ja", "th")

        private val MIME_TYPES = mapOf(
            "html" to "text/html",
            "js" to "application/javascript",
            "mjs" to "application/javascript",
            "css" to "text/css",
            "json" to "application/json",
            "svg" to "image/svg+xml",
            "png" to "image/png",
            "jpg" to "image/jpeg",
            "jpeg" to "image/jpeg",
            "webp" to "image/webp",
            "ico" to "image/x-icon",
            "woff" to "font/woff",
            "woff2" to "font/woff2",
            "ttf" to "font/ttf",
            "otf" to "font/otf"
        )

        private fun isText(mime: String): Boolean =
            mime.startsWith("text/") || mime.contains("javascript") ||
                mime.contains("json") || mime.contains("xml")

        private fun trimSlashes(value: String): String =
            value.trim('/')

        private fun extensionOf(path: String): String {
            val dot = path.lastIndexOf('.')
            return if (dot >= 0) path.substring(dot + 1).lowercase(Locale.ROOT) else ""
        }

        private fun sanitizeName(name: String): String =
            name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifEmpty { "receipt.png" }
    }
}
