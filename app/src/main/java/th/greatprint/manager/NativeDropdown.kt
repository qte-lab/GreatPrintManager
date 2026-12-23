package th.greatprint.manager

import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.Rect
import org.json.JSONArray
import org.json.JSONObject
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.glass.GlassDropdownPopup
import top.yukonga.miuix.kmp.glass.GlassPopupItem

/** One selectable row of a web dropdown rendered by Miuix. */
data class NativeDropdownOption(val value: String, val label: String)

/** Web trigger bounds in CSS pixels relative to the WebView viewport. */
data class NativeDropdownRect(val left: Float, val top: Float, val right: Float, val bottom: Float)

/** A dropdown request forwarded from the web Dropdown component. */
data class NativeDropdownRequest(
    val id: String,
    val options: List<NativeDropdownOption>,
    val selectedIndex: Int,
    val rect: NativeDropdownRect,
) {
    companion object {
        fun parse(id: String, payloadJson: String): NativeDropdownRequest? = runCatching {
            val json = JSONObject(payloadJson)
            val array = json.optJSONArray("options") ?: JSONArray()
            val options = (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                NativeDropdownOption(
                    value = item.optString("value"),
                    label = item.optString("label"),
                )
            }
            if (options.isEmpty()) return@runCatching null
            val rect = json.optJSONObject("rect") ?: JSONObject()
            NativeDropdownRequest(
                id = id,
                options = options,
                selectedIndex = json.optInt("selectedIndex", -1),
                rect = NativeDropdownRect(
                    left = rect.optDouble("left", 0.0).toFloat(),
                    top = rect.optDouble("top", 0.0).toFloat(),
                    right = rect.optDouble("right", 0.0).toFloat(),
                    bottom = rect.optDouble("bottom", 0.0).toFloat(),
                ),
            )
        }.getOrNull()
    }
}

/**
 * Shows a web-initiated dropdown as a Miuix glass popup anchored to the web
 * trigger's window bounds. Kept composed while [show] animates out.
 */
@Composable
fun BoxScope.NativeDropdownPopup(
    show: Boolean,
    request: NativeDropdownRequest,
    anchorBounds: Rect,
    backdrop: Backdrop?,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit,
) {
    GlassDropdownPopup(
        show = show,
        onDismissRequest = onDismiss,
        anchorBounds = anchorBounds,
        backdrop = backdrop,
    ) {
        request.options.forEachIndexed { index, option ->
            GlassPopupItem(
                text = option.label,
                selected = index == request.selectedIndex,
                onClick = { onSelect(option.value) },
            )
        }
    }
}
