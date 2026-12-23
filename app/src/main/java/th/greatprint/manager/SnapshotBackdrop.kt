package th.greatprint.manager

import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.Window
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect as ComposeRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlinx.coroutines.suspendCancellableCoroutine
import top.yukonga.miuix.kmp.blur.Backdrop
import kotlin.coroutines.resume
import kotlin.math.roundToInt

/**
 * A Miuix [Backdrop] filled from a bitmap snapshot of the live window pixels.
 *
 * Glass surfaces normally sample a Compose-recorded layer. A WebView cannot be
 * recorded into that layer reliably: its rendered content either flickers or
 * turns blank because Chromium draws through a hardware functor that does not
 * survive offscreen re-recording. Instead the host captures a downscaled
 * PixelCopy snapshot and this backdrop presents it in window coordinates so
 * glass surfaces sample it at their actual screen position.
 *
 * [snapshotBounds] is the window-space rectangle where the snapshot content is
 * shown. Glass consumers compute their offset from [LayoutCoordinates.positionInWindow],
 * so a snapshot can cover just the navigation bar strip without recording the
 * bar itself (which would create a self-sampling feedback loop).
 */
@Stable
internal class SnapshotBackdrop : Backdrop {
    var image by mutableStateOf<ImageBitmap?>(null)
        private set
    var snapshotBounds by mutableStateOf(ComposeRect.Zero)
        private set

    /** Painted behind the snapshot so blur kernels near edges never see transparency. */
    var backgroundColor by mutableStateOf(Color.Transparent)

    /** Coordinates of the full-window surface hosting this backdrop, used to clamp blur edges. */
    var hostCoordinates by mutableStateOf<LayoutCoordinates?>(null)

    override val isCoordinatesDependent: Boolean = true

    override val backdropCoordinates: LayoutCoordinates?
        get() = hostCoordinates?.takeIf { it.isAttached }

    fun update(bitmap: Bitmap, bounds: ComposeRect) {
        image = bitmap.asImageBitmap()
        snapshotBounds = bounds
    }

    fun clear() {
        image = null
    }

    override fun DrawScope.drawBackdrop(
        density: Density,
        coordinates: LayoutCoordinates?,
        layerBlock: (GraphicsLayerScope.() -> Unit)?,
        downscaleFactor: Float,
    ) {
        // Cover the whole padded recording area with the theme background first.
        if (backgroundColor.alpha > 0f) {
            drawRect(
                color = backgroundColor,
                topLeft = Offset(-size.width, -size.height),
                size = Size(size.width * 3f, size.height * 3f),
            )
        }
        val snapshot = image ?: return
        val consumer = coordinates ?: return
        val consumerOrigin = runCatching { consumer.positionInWindow() }.getOrNull() ?: return
        val bounds = snapshotBounds
        if (bounds.width <= 0f || bounds.height <= 0f) return

        val scale = if (downscaleFactor > 1f) 1f / downscaleFactor else 1f
        val left = (bounds.left - consumerOrigin.x) * scale
        val top = (bounds.top - consumerOrigin.y) * scale
        val width = (bounds.width * scale).roundToInt().coerceAtLeast(1)
        val height = (bounds.height * scale).roundToInt().coerceAtLeast(1)
        drawImage(
            image = snapshot,
            dstOffset = IntOffset(left.roundToInt(), top.roundToInt()),
            dstSize = IntSize(width, height),
            filterQuality = FilterQuality.Low,
        )
    }
}

/**
 * Copies [sourceRect] of [window] into a fresh bitmap scaled to [destWidth] x
 * [destHeight]. Returns null when the copy fails.
 */
internal suspend fun captureWindowSnapshot(
    window: Window,
    sourceRect: Rect,
    destWidth: Int,
    destHeight: Int,
): Bitmap? {
    if (sourceRect.width() <= 0 || sourceRect.height() <= 0) return null
    if (destWidth <= 0 || destHeight <= 0) return null
    val bitmap = runCatching {
        Bitmap.createBitmap(destWidth, destHeight, Bitmap.Config.ARGB_8888)
    }.getOrNull() ?: return null
    return suspendCancellableCoroutine { continuation ->
        runCatching {
            PixelCopy.request(
                window,
                sourceRect,
                bitmap,
                { result ->
                    if (continuation.isActive) {
                        continuation.resume(if (result == PixelCopy.SUCCESS) bitmap else null)
                    }
                },
                Handler(Looper.getMainLooper()),
            )
        }.onFailure {
            if (continuation.isActive) continuation.resume(null)
        }
    }
}
