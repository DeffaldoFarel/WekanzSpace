package id.wekanz.space

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import android.webkit.WebView
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread
import org.json.JSONObject

/** Menyimpan atau membuka file dari halamannya, yang tidak bisa dilakukan WebView. */
class PageFiles(private val activity: Activity, private val webView: WebView) {
  /** Untuk unduhan yang tidak diserahkan lewat src/lib/native-app.ts. */
  fun fetchFromPage(url: String, open: Boolean) {
    webView.evaluateJavascript(
      """
      fetch(${JSONObject.quote(url)}).then((response) => response.blob()).then(async (blob) => {
        const data = await blob.arrayBuffer()
        WekanzApp.postMessage(JSON.stringify({ type: "file", name: "", mime: blob.type, open: $open }))
        WekanzApp.postMessage(data)
      })
      """.trimIndent(),
      null,
    )
  }

  fun receive(name: String, mime: String, open: Boolean, data: ByteArray) {
    val types = MimeTypeMap.getSingleton()
    val safeName = name.replace(Regex("""[\\/:*?"<>|\p{Cntrl}]"""), "_").trim(' ', '.')
    val fileName = safeName.ifEmpty {
      "WekanzSpace." + (types.getExtensionFromMimeType(mime) ?: "bin")
    }
    val type = types.getMimeTypeFromExtension(fileName.substringAfterLast('.', "").lowercase())
      ?: "application/octet-stream"
    thread {
      val message = try {
        // Sebelum Android 10, menyimpan ke Downloads butuh izin tersendiri.
        if (open || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
          view(fileName, type, data)
          null
        } else {
          save(fileName, type, data)
          "Saved to Downloads"
        }
      } catch (_: ActivityNotFoundException) {
        "No app can open this file"
      } catch (_: IOException) {
        "Couldn’t save the file"
      }
      if (message != null) {
        activity.runOnUiThread { Toast.makeText(activity, message, Toast.LENGTH_SHORT).show() }
      }
    }
  }

  private fun save(name: String, type: String, data: ByteArray) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val resolver = activity.contentResolver
    val uri = resolver.insert(
      MediaStore.Downloads.EXTERNAL_CONTENT_URI,
      ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, name)
        put(MediaStore.Downloads.MIME_TYPE, type)
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      },
    ) ?: throw IOException()
    try {
      (resolver.openOutputStream(uri) ?: throw IOException()).use { it.write(data) }
    } catch (error: IOException) {
      resolver.delete(uri, null, null)
      throw error
    }
  }

  private fun view(name: String, type: String, data: ByteArray) {
    val folder = File(activity.cacheDir, "opened").apply { mkdirs() }
    val file = File(folder, name).apply { writeBytes(data) }
    val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
    activity.startActivity(
      Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, type)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    )
  }
}
