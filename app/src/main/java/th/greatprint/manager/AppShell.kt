package th.greatprint.manager

import android.webkit.WebView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.blur.layerBackdrop
import top.yukonga.miuix.kmp.blur.rememberLayerBackdrop
import top.yukonga.miuix.kmp.glass.GlassNavigationBar
import top.yukonga.miuix.kmp.glass.GlassNavigationItem
import top.yukonga.miuix.kmp.glass.GlassTopAppBar
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.Add
import top.yukonga.miuix.kmp.icon.symbol.Contacts
import top.yukonga.miuix.kmp.icon.symbol.Document
import top.yukonga.miuix.kmp.icon.symbol.HomeScreen
import top.yukonga.miuix.kmp.icon.symbol.Settings
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.MiuixTheme

/** Width below which the native Miuix navigation replaces the web navigation. */
private val CompactNavBreakpoint = 640.dp

/** Destinations shared by the native Miuix shell and the React SPA. */
enum class Destination(val jsKey: String) {
    DASHBOARD("dashboard"),
    NEW("new"),
    CUSTOMERS("customers"),
    ORDERS("orders"),
    SETTINGS("settings");

    companion object {
        fun fromJs(key: String?): Destination? = entries.firstOrNull { it.jsKey == key }
    }
}

/**
 * Root Miuix shell. Below 640dp the shell owns the top bar and bottom
 * navigation; wider layouts keep the full-screen WebView with its own web
 * sidebar. The WebView stays mounted for every destination so its JavaScript
 * bridge and IndexedDB remain alive. Web dropdowns are rendered by Miuix as
 * glass popups at the trigger's WebView coordinates.
 */
@Composable
fun AppShell(
    webView: WebView,
    bridgeReady: Boolean,
    destination: Destination,
    onDestinationChange: (Destination) -> Unit,
    i18n: I18nBundle,
    dropdownRequest: NativeDropdownRequest?,
    dropdownVisible: Boolean,
    onDropdownResult: (String, String?) -> Unit,
    dialogRequest: NativeDialogRequest?,
    dialogVisible: Boolean,
    onDialogResult: (String?) -> Unit,
    onDialogDismissFinished: (String) -> Unit,
) {
    val backdrop = rememberLayerBackdrop(backgroundColor = MiuixTheme.colorScheme.background)

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val compactNav = maxWidth < CompactNavBreakpoint
        val density = LocalDensity.current
        var webBounds by remember { mutableStateOf(Rect.Zero) }

        // Tell the web app which navigation layer is active so it hides or
        // shows its own sidebar accordingly.
        LaunchedEffect(compactNav, bridgeReady) {
            if (bridgeReady) {
                webView.evaluateJavascript(
                    "window.__GreatPrintSetCompactNav && window.__GreatPrintSetCompactNav($compactNav)",
                    null,
                )
            }
        }

        val navItems = remember(i18n) {
            listOf(
                GlassNavigationItem(
                    icon = MiuixIcons.Symbol.HomeScreen.toImageVector(defaultSize = 25.dp),
                    label = i18n.text("nav.dashboard"),
                ),
                GlassNavigationItem(
                    icon = MiuixIcons.Symbol.Add.toImageVector(defaultSize = 25.dp),
                    label = i18n.text("nav.new"),
                ),
                GlassNavigationItem(
                    icon = MiuixIcons.Symbol.Contacts.toImageVector(defaultSize = 25.dp),
                    label = i18n.text("nav.customers"),
                ),
                GlassNavigationItem(
                    icon = MiuixIcons.Symbol.Document.toImageVector(defaultSize = 25.dp),
                    label = i18n.text("nav.orders"),
                ),
                GlassNavigationItem(
                    icon = MiuixIcons.Symbol.Settings.toImageVector(defaultSize = 25.dp),
                    label = i18n.text("nav.settings"),
                ),
            )
        }

        Scaffold(
            topBar = {
                if (compactNav) {
                    GlassTopAppBar(
                        title = i18n.text("nav.${destination.jsKey}"),
                        expandable = false,
                        backdrop = backdrop,
                    )
                }
            },
            bottomBar = {
                if (compactNav) {
                    GlassNavigationBar(
                        items = navItems,
                        selectedIndex = destination.ordinal,
                        onSelect = { index -> onDestinationChange(Destination.entries[index]) },
                        backdrop = backdrop,
                    )
                }
            },
            containerColor = MiuixTheme.colorScheme.background,
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                // Capture a plain background for Glass sampling instead of recording the
                // WebView surface into a graphics layer, which can break WebView rendering.
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(MiuixTheme.colorScheme.background)
                        .layerBackdrop(backdrop),
                )
                AndroidView(
                    factory = { webView },
                    modifier = Modifier
                        .fillMaxSize()
                        .onGloballyPositioned { webBounds = it.boundsInWindow() },
                )
                // Hosted by the root Scaffold so the glass dialog covers the
                // full window, including the bars and the WebView surface.
                NativeDialogHost(
                    show = dialogVisible,
                    request = dialogRequest,
                    backdrop = backdrop,
                    onConfirm = { result -> onDialogResult(result) },
                    onDismiss = { onDialogResult(null) },
                    onDismissFinished = onDialogDismissFinished,
                )
            }
        }

        val request = dropdownRequest
        if (request != null) {
            // Web triggers report CSS pixels relative to the WebView viewport.
            val scale = density.density
            val anchorBounds = Rect(
                left = webBounds.left + request.rect.left * scale,
                top = webBounds.top + request.rect.top * scale,
                right = webBounds.left + request.rect.right * scale,
                bottom = webBounds.top + request.rect.bottom * scale,
            )
            NativeDropdownPopup(
                show = dropdownVisible,
                request = request,
                anchorBounds = anchorBounds,
                backdrop = backdrop,
                onDismiss = { onDropdownResult(request.id, null) },
                onSelect = { value -> onDropdownResult(request.id, value) },
            )
        }
    }
}
