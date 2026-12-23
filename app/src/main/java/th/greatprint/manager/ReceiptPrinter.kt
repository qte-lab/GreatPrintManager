package th.greatprint.manager

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.util.Base64
import java.io.FileOutputStream

/**
 * Sends a rendered receipt image to Android's system print dialog. The page
 * uses the media size and resolution chosen by the print service, and the
 * receipt is scaled to fit while keeping its aspect ratio.
 */
object ReceiptPrinter {
    fun print(context: Context, base64Png: String, jobName: String): Boolean {
        val bytes = runCatching { Base64.decode(base64Png, Base64.DEFAULT) }.getOrNull()
            ?: return false
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return false
        val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
            ?: return false
        val adapter = ReceiptPrintAdapter(bitmap, jobName)
        val attributes = PrintAttributes.Builder()
            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
            .setResolution(PrintAttributes.Resolution("receipt", "receipt", 300, 300))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .build()
        printManager.print(jobName, adapter, attributes)
        return true
    }

    private class ReceiptPrintAdapter(
        private val bitmap: Bitmap,
        private val jobName: String,
    ) : PrintDocumentAdapter() {
        private var attributes: PrintAttributes? = null

        override fun onLayout(
            oldAttributes: PrintAttributes?,
            newAttributes: PrintAttributes,
            cancellationSignal: CancellationSignal?,
            callback: LayoutResultCallback,
            extras: Bundle?,
        ) {
            if (cancellationSignal?.isCanceled == true) {
                callback.onLayoutCancelled()
                return
            }
            attributes = newAttributes
            val info = PrintDocumentInfo.Builder("$jobName.pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_PHOTO)
                .setPageCount(1)
                .build()
            callback.onLayoutFinished(info, oldAttributes != newAttributes)
        }

        override fun onWrite(
            pages: Array<out PageRange>?,
            destination: ParcelFileDescriptor,
            cancellationSignal: CancellationSignal?,
            callback: WriteResultCallback,
        ) {
            val attr = attributes ?: PrintAttributes.Builder().build()
            val resolution = attr.resolution
                ?: PrintAttributes.Resolution("receipt", "receipt", 300, 300)
            val mediaSize = attr.mediaSize ?: PrintAttributes.MediaSize.ISO_A4
            // MediaSize is expressed in thousandths of an inch (mils).
            val pageWidth =
                (mediaSize.widthMils * resolution.horizontalDpi / 1000).coerceAtLeast(1)
            val pageHeight =
                (mediaSize.heightMils * resolution.verticalDpi / 1000).coerceAtLeast(1)
            val document = PdfDocument()
            try {
                val pageInfo = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, 1).create()
                val page = document.startPage(pageInfo)
                val canvas: Canvas = page.canvas
                canvas.drawColor(Color.WHITE)
                // Keep a small margin and scale the receipt to fit the page.
                val margin = minOf(pageWidth, pageHeight) * 0.05f
                val availW = pageWidth - margin * 2
                val availH = pageHeight - margin * 2
                val scale = minOf(availW / bitmap.width, availH / bitmap.height)
                val drawW = bitmap.width * scale
                val drawH = bitmap.height * scale
                val left = (pageWidth - drawW) / 2f
                val top = margin
                val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
                canvas.drawBitmap(
                    bitmap,
                    null,
                    RectF(left, top, left + drawW, top + drawH),
                    paint,
                )
                document.finishPage(page)
                FileOutputStream(destination.fileDescriptor).use { out ->
                    document.writeTo(out)
                }
                callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } catch (e: Exception) {
                callback.onWriteFailed(e.message)
            } finally {
                document.close()
            }
        }
    }
}
