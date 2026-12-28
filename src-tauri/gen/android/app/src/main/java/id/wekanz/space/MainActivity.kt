package id.wekanz.space

import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** Websitenya sendiri diatur di src/mobile.rs; di sini yang khas Android. */
class MainActivity : TauriActivity() {
  private val handler = Handler(Looper.getMainLooper())
  private lateinit var webView: WebView

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Halamannya tidak tertutup bilah sistem, kamera, dan papan ketik.
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { view, insets ->
      val space: Insets = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(space.left, space.top, space.right, space.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    setPageColor(getColor(R.color.page))
    val files = PageFiles(this, webView)
    PageMessages(files, ::setPageColor).listen(webView)
    webView.setDownloadListener { url, _, _, _, _ ->
      if (url.startsWith("blob:")) files.fetchFromPage(url, open = false)
      else openOutside(this, url)
    }
    // Tauri memasang kliennya sesudah ini, sebelum halamannya mulai dimuat.
    webView.post {
      webView.webViewClient = PageClient(this, webView.webViewClient, files, ::takeBackButton)
    }
  }

  /** Bilah status dan navigasi sewarna dengan halamannya, juga sebelum termuat. */
  private fun setPageColor(color: Int) {
    window.decorView.setBackgroundColor(color)
    webView.setBackgroundColor(color)
    val bright = Color.luminance(color) > 0.5
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = bright
      isAppearanceLightNavigationBars = bright
    }
  }

  private val back = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      if (webView.url.orEmpty().startsWith(OFFLINE)) {
        moveTaskToBack(true)
        return
      }
      var answered = false
      val leave = { handled: Boolean ->
        if (!answered) {
          answered = true
          if (!handled) {
            if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
          }
        }
      }
      // Halamannya menutup dulu menu atau dialog yang terbuka (back-closes.ts).
      webView.evaluateJavascript("!dispatchEvent(new Event('appback', { cancelable: true }))") {
        leave(it == "true")
      }
      // Halaman yang macet tidak ikut menahan tombolnya.
      handler.postDelayed({ leave(false) }, 700)
    }
  }

  /** Yang dipasang terakhir ditanya lebih dulu; Tauri juga memasang miliknya. */
  private fun takeBackButton() {
    back.remove()
    onBackPressedDispatcher.addCallback(this, back)
  }
}
