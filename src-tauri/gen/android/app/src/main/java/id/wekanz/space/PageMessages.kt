package id.wekanz.space

import android.graphics.Color
import android.webkit.WebView
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

/** Pesan dari src/lib/native-app.ts, sebagai `WekanzApp`. Hanya untuk websitenya. */
class PageMessages(private val files: PageFiles, private val setPageColor: (Int) -> Unit) {
  /** Keterangan file yang isinya datang di pesan berikutnya. */
  private var file: JSONObject? = null

  fun listen(webView: WebView) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
      !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
    ) return
    WebViewCompat.addWebMessageListener(webView, "WekanzApp", setOf(SITE)) { _, message, _, isMainFrame, _ ->
      if (isMainFrame) receive(message)
    }
  }

  private fun receive(message: WebMessageCompat) {
    if (message.type == WebMessageCompat.TYPE_ARRAY_BUFFER) {
      val about = file ?: return
      file = null
      files.receive(
        about.optString("name"),
        about.optString("mime"),
        about.optBoolean("open"),
        message.arrayBuffer,
      )
      return
    }
    try {
      val data = JSONObject(message.data ?: return)
      when (data.optString("type")) {
        "file" -> file = data
        "color" -> setPageColor(Color.parseColor(data.getString("color")))
      }
    } catch (_: JSONException) {
    } catch (_: IllegalArgumentException) {
    }
  }
}
