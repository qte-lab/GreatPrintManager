package th.greatprint.manager

import android.view.Window
import android.webkit.WebView
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.glass.GlassNavigationBar
import top.yukonga.miuix.kmp.glass.GlassNavigationItem
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.Add
import top.yukonga.miuix.kmp.icon.symbol.Contacts
import top.yukonga.miuix.kmp.icon.symbol.Document
import top.yukonga.miuix.kmp.icon.symbol.HomeScreen
import top.yukonga.miuix.kmp.icon.symbol.Settings
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.MiuixTheme
import kotlin.math.roundToInt

/** Width below which the native Miuix navigation replaces the web navigation. */
private val CompactNavBreakpoint = 640.dp

/** Maximum width of the floating glass navigation capsule. */
private val NavigationBarMaxWidth = 440.dp

/** Horizontal inset of the floating navigation capsule from the screen edges. */
private val NavigationBarHorizontalMargin = 16.dp

/** Extra window pixels captured around the bar so blur kernels have real content. */
private val SnapshotMargin = 12.dp

/** Downscaled capture factor for the navigation backdrop (blurred anyway). */
private const val NavBackdropScale = 0.25f

/** Refresh cadence of the navigation backdrop in milliseconds. */
private const val NavBackdropIntervalMs = 90L

/** Downscaled capture factor for the full-window overlay backdrop. */
private const val OverlayBackdropScale = 0.16f

/** Refresh cadence of the idle overlay backdrop in milliseconds. */
private const val OverlayBackdropIntervalMs = 1000L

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
 * Root Miuix shell. Below 640dp the shell owns the floating bottom navigation;
 * the web app already renders its own top header, so no native top bar is
 * shown in any layout. Wider layouts keep the full-screen WebView with its own
 * web sidebar. The WebView stays mounted for every destination so its
 * JavaScript bridge and IndexedDB remain alive. Web dropdowns are rendered by
 * Miuix as glass popups at the trigger's WebView coordinates.
 */
@Composable
fun AppShell(
    webView: WebView,
    window: Window,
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
    // Glass surfaces sample window snapshots instead of a Compose-recorded
    // layer: recording the WebView into an offscreen layer makes Chromium's
    // content flicker or disappear. The navigation bar gets a live strip of the
    // page behind it; dialogs and dropdowns sample a full-window snapshot that
    // freezes while they are open.
    val navBackdrop = remember { SnapshotBackdrop() }
    val overlayBackdrop = remember { SnapshotBackdrop() }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val compactNav = maxWidth < CompactNavBreakpoint
        val density = LocalDensity.current
        var webBounds by remember { mutableStateOf(Rect.Zero) }
        var barBounds by remember { mutableStateOf(Rect.Zero) }
        var rootBounds by remember { mutableStateOf(Rect.Zero) }
        val dialogVisibleState by rememberUpdatedState(dialogVisible)
        val dropdownVisibleState by rememberUpdatedState(dropdownVisible)

        val backdropBackground = MiuixTheme.colorScheme.background
        SideEffect {
            navBackdrop.backgroundColor = backdropBackground
            overlayBackdrop.backgroundColor = backdropBackground
        }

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

        // Live snapshot behind the floating navigation bar. The strip is copied
        // from just above the bar and presented at the bar's own position, so
        // the bar's glass never samples itself (which would oscillate).
        val marginPx = with(density) { SnapshotMargin.toPx() }
        val lifecycleOwner = LocalLifecycleOwner.current
        LaunchedEffect(compactNav, window, marginPx, lifecycleOwner) {
            if (!compactNav) {
                navBackdrop.clear()
                return@LaunchedEffect
            }
            lifecycleOwner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                while (isActive) {
                    val bar = barBounds
                    if (bar.width > 1f && bar.height > 1f) {
                        val dest = Rect(
                            bar.left - marginPx,
                            bar.top - marginPx,
                            bar.right + marginPx,
                            bar.bottom + marginPx,
                        )
                        val source = Rect(dest.left, dest.top - dest.height, dest.right, dest.top)
                        val src = android.graphics.Rect(
                            source.left.roundToInt(),
                            source.top.roundToInt(),
                            source.right.roundToInt(),
                            source.bottom.roundToInt(),
                        )
                        if (src.top >= 0 && src.left >= 0 && src.right <= window.decorView.width) {
                            val destWidth = (src.width() * NavBackdropScale).roundToInt().coerceAtLeast(1)
                            val destHeight = (src.height() * NavBackdropScale).roundToInt().coerceAtLeast(1)
                            val shot = captureWindowSnapshot(window, src, destWidth, destHeight)
                            if (shot != null) navBackdrop.update(shot, dest)
                        }
                    }
                    delay(NavBackdropIntervalMs)
                }
            }
        }

        // Idle full-window snapshot for glass dialogs and dropdowns. Updates
        // pause while an overlay is visible so the overlay never captures
        // itself through the window.
        LaunchedEffect(window, lifecycleOwner) {
            lifecycleOwner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                while (isActive) {
                    if (!dialogVisibleState && !dropdownVisibleState) {
                        val bounds = rootBounds
                        if (bounds.width > 1f && bounds.height > 1f) {
                            val src = android.graphics.Rect(
                                bounds.left.roundToInt(),
                                bounds.top.roundToInt(),
                                bounds.right.roundToInt(),
                                bounds.bottom.roundToInt(),
                            )
                            if (src.width() > 0 && src.height() > 0) {
                                val destWidth = (src.width() * OverlayBackdropScale).roundToInt().coerceAtLeast(1)
                                val destHeight = (src.height() * OverlayBackdropScale).roundToInt().coerceAtLeast(1)
                                val shot = captureWindowSnapshot(window, src, destWidth, destHeight)
                                if (shot != null) overlayBackdrop.update(shot, bounds)
                            }
                        }
                    }
                    delay(OverlayBackdropIntervalMs)
                }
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
            bottomBar = {
                if (compactNav) {
                    // A floating glass capsule inset from the screen edges rather
                    // than a full-width bar.
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        GlassNavigationBar(
                            items = navItems,
                            selectedIndex = destination.ordinal,
                            onSelect = { index -> onDestinationChange(Destination.entries[index]) },
                            backdrop = navBackdrop,
                            modifier = Modifier
                                .widthIn(max = NavigationBarMaxWidth)
                                .padding(horizontal = NavigationBarHorizontalMargin)
                                .onGloballyPositioned { barBounds = it.boundsInWindow() },
                        )
                    }
                }
            },
            containerColor = MiuixTheme.colorScheme.background,
        ) { innerPadding ->
            // The floating glass nav bar overlays the WebView, so the content
            // only keeps the top/side insets instead of reserving a bottom safe
            // area. The web page adds scroll clearance for the bar via CSS.
            val contentPadding = if (compactNav) {
                val layoutDirection = LocalLayoutDirection.current
                PaddingValues(
                    start = innerPadding.calculateLeftPadding(layoutDirection),
                    top = innerPadding.calculateTopPadding(),
                    end = innerPadding.calculateRightPadding(layoutDirection),
                    bottom = 0.dp,
                )
            } else {
                innerPadding
            }
            if (compactNav) {
                val bottomInset = innerPadding.calculateBottomPadding()
                LaunchedEffect(bottomInset, bridgeReady) {
                    if (bridgeReady) {
                        val clearance = (bottomInset + 12.dp).value
                        webView.evaluateJavascript(
                            "document.documentElement.style.setProperty('--native-nav-clearance', '${clearance}px')",
                            null,
                        )
                    }
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .onGloballyPositioned {
                        rootBounds = it.boundsInWindow()
                        navBackdrop.hostCoordinates = it
                        overlayBackdrop.hostCoordinates = it
                    },
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(contentPadding),
                ) {
                    AndroidView(
                        factory = { webView },
                        modifier = Modifier
                            .fillMaxSize()
                            .onGloballyPositioned { webBounds = it.boundsInWindow() },
                    )
                }
                // Hosted by the root Scaffold so the glass dialog covers the
                // full window, including the bars and the WebView surface.
                NativeDialogHost(
                    show = dialogVisible,
                    request = dialogRequest,
                    backdrop = overlayBackdrop,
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
                backdrop = overlayBackdrop,
                onDismiss = { onDropdownResult(request.id, null) },
                onSelect = { value -> onDropdownResult(request.id, value) },
            )
        }
    }
}
