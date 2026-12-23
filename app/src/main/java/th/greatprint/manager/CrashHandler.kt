package th.greatprint.manager

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.TextView
import androidx.activity.ComponentActivity
import java.io.File
import kotlin.system.exitProcess

/**
 * Captures uncaught exceptions so crash stacks can be read directly on the device
 * when no adb connection is available, while keeping the original stack in logcat.
 */
class CrashHandler(private val context: Context) : Thread.UncaughtExceptionHandler {
    private val previous = Thread.getDefaultUncaughtExceptionHandler()

    override fun uncaughtException(thread: Thread, error: Throwable) {
        val stack = Log.getStackTraceString(error)
        Log.e(TAG, "Uncaught exception on ${thread.name}", error)
        val shown = runCatching {
            File(context.filesDir, "crash.txt").writeText(stack)
            context.startActivity(
                Intent(context, CrashActivity::class.java)
                    .putExtra(EXTRA_STACK, stack)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
            )
        }.isSuccess
        if (shown) {
            exitProcess(1)
        } else {
            previous?.uncaughtException(thread, error)
        }
    }

    companion object {
        private const val TAG = "GreatPrintCrash"
        const val EXTRA_STACK = "stack"
    }
}

/** Minimal stack trace viewer shown in place of a silent crash. */
class CrashActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val text = intent.getStringExtra(CrashHandler.EXTRA_STACK)
            ?: File(filesDir, "crash.txt").runCatching { readText() }.getOrDefault("Unknown crash")
        val view = TextView(this).apply {
            this.text = text
            textSize = 11f
            setPadding(24, 48, 24, 24)
            setBackgroundColor(0xFFFFFFFF.toInt())
            setTextColor(0xFFB00020.toInt())
        }
        setContentView(view)
    }
}
