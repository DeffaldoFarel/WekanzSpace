package id.wekanz.space

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient

/** Sama dengan alamat di tauri.conf.json. */
const val SITE = "https://space.wekanz.id"

/** Halaman di folder offline/, yang dilayani Tauri tanpa internet. */
const val OFFLINE = "http://tauri.localhost/index.html"

private val OUTSIDE = setOf("http", "https", "mailto", "tel")

/** Buka di browser atau aplikasi lain. */
fun openOutside(activity: Activity, url: String) {
  val uri = Uri.parse(url)
  if (uri.scheme !in OUTSIDE) return
  try {
    activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
  } catch (_: ActivityNotFoundException) {
    // Tidak ada aplikasi untuk membukanya.
  }
}

/** Menambah tautan keluar dan halaman terputus pada klien milik Tauri. */
class PageClient(
  private val activity: Activity,
  private val tauri: WebViewClient,
  private val files: PageFiles,
  private val started: () -> Unit,
) : WebViewClient() {
  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    // Sematan seperti video mengurus halamannya sendiri.
    if (!request.isForMainFrame) return false
    val url = request.url
    if (url.scheme == "blob") {
      files.fetchFromPage(url.toString(), open = true)
      return true
    }
    if ("${url.scheme}://${url.authority}" == SITE) {
      return tauri.shouldOverrideUrlLoading(view, request)
    }
    openOutside(activity, url.toString())
    return true
  }

  override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
    val url = request.url.toString()
    if (request.isForMainFrame && url.startsWith(SITE)) view.loadUrl("$OFFLINE#$url")
    else tauri.onReceivedError(view, request, error)
  }

  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
    tauri.shouldInterceptRequest(view, request)

  override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
    started()
    tauri.onPageStarted(view, url, favicon)
  }

  override fun onPageFinished(view: WebView, url: String) = tauri.onPageFinished(view, url)

  override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) =
    tauri.doUpdateVisitedHistory(view, url, isReload)
}
