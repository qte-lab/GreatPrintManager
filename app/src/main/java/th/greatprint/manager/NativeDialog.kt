package th.greatprint.manager

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.glass.GlassDialog
import top.yukonga.miuix.kmp.glass.GlassDialogButton
import top.yukonga.miuix.kmp.glass.GlassDialogButtonRole
import top.yukonga.miuix.kmp.glass.GlassTextField
import top.yukonga.miuix.kmp.theme.MiuixTheme

/** A single editable field of a native form dialog. */
data class NativeDialogField(
    val key: String,
    val label: String,
    val value: String,
    val multiline: Boolean,
    val numeric: Boolean,
    val required: Boolean,
)

/**
 * A web-initiated dialog request. Confirm dialogs only show title/message and
 * return "confirm" (or null when dismissed); form dialogs render [fields] and
 * return a JSON object of the entered values.
 */
data class NativeDialogRequest(
    val id: String,
    val isForm: Boolean,
    val title: String,
    val message: String,
    val confirmLabel: String,
    val cancelLabel: String,
    val destructive: Boolean,
    val fields: List<NativeDialogField>,
) {
    companion object {
        fun parse(id: String, payloadJson: String): NativeDialogRequest? = runCatching {
            val json = JSONObject(payloadJson)
            val array = json.optJSONArray("fields") ?: JSONArray()
            val fields = (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                val key = item.optString("key")
                if (key.isEmpty()) return@mapNotNull null
                NativeDialogField(
                    key = key,
                    label = item.optString("label").ifEmpty { key },
                    value = item.optString("value"),
                    multiline = item.optBoolean("multiline", false),
                    numeric = item.optString("keyboard", "text") == "number",
                    required = item.optBoolean("required", false),
                )
            }
            val isForm = json.optString("kind", "confirm") == "form"
            if (isForm && fields.isEmpty()) return@runCatching null
            NativeDialogRequest(
                id = id,
                isForm = isForm,
                title = json.optString("title"),
                message = json.optString("message"),
                confirmLabel = json.optString("confirmLabel").ifEmpty { "OK" },
                cancelLabel = json.optString("cancelLabel").ifEmpty { "Cancel" },
                destructive = json.optBoolean("destructive", false),
                fields = fields,
            )
        }.getOrNull()
    }
}

/**
 * Hosts the Miuix glass dialog requested by the web UI. Must stay composed
 * while [show] animates out so the glass surface keeps its content until
 * [onDismissFinished] fires.
 */
@Composable
fun NativeDialogHost(
    show: Boolean,
    request: NativeDialogRequest?,
    backdrop: Backdrop?,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
    onDismissFinished: (String) -> Unit,
) {
    if (request == null) return
    val fieldStates = remember(request.id) {
        request.fields.map { TextFieldState(it.value) }
    }
    val canSubmit = !request.isForm || request.fields.withIndex().all { (index, field) ->
        !field.required || fieldStates[index].text.isNotBlank()
    }

    GlassDialog(
        show = show,
        onDismissRequest = onDismiss,
        onDismissFinished = { onDismissFinished(request.id) },
        backdrop = backdrop,
        title = request.title.ifBlank { null },
        summary = request.message.ifBlank { null },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (request.isForm) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 320.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    request.fields.forEachIndexed { index, field ->
                        GlassTextField(
                            state = fieldStates[index],
                            modifier = Modifier.fillMaxWidth(),
                            label = field.label,
                            useLabelAsPlaceholder = field.value.isEmpty(),
                            keyboardOptions = KeyboardOptions(
                                keyboardType = if (field.numeric) {
                                    KeyboardType.Number
                                } else {
                                    KeyboardType.Text
                                },
                            ),
                            lineLimits = if (field.multiline) {
                                TextFieldLineLimits.MultiLine(
                                    minHeightInLines = 2,
                                    maxHeightInLines = 4,
                                )
                            } else {
                                TextFieldLineLimits.SingleLine
                            },
                        )
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                GlassDialogButton(
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f),
                    role = GlassDialogButtonRole.Normal,
                ) {
                    Text(request.cancelLabel, style = MiuixTheme.textStyles.button)
                }
                GlassDialogButton(
                    onClick = {
                        if (request.isForm) {
                            val result = JSONObject()
                            request.fields.forEachIndexed { index, field ->
                                result.put(field.key, fieldStates[index].text.toString())
                            }
                            onConfirm(result.toString())
                        } else {
                            onConfirm("confirm")
                        }
                    },
                    modifier = Modifier.weight(1f),
                    enabled = canSubmit,
                    role = if (request.destructive) {
                        GlassDialogButtonRole.Destructive
                    } else {
                        GlassDialogButtonRole.Primary
                    },
                ) {
                    Text(request.confirmLabel, style = MiuixTheme.textStyles.button)
                }
            }
        }
    }
}
