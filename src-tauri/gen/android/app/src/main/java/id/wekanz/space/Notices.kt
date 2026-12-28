package id.wekanz.space

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

private const val CHANNEL = "reminders"
private const val PAGE = "page"

/** Halaman di balik pemberitahuan yang ditekan, misalnya "/p/abc#blok". */
fun pageOf(intent: Intent?): String? =
  intent?.getStringExtra(PAGE)?.takeIf { Regex("""/(p/[\w-]+(#[\w-]+)?)?""").matches(it) }

/** Alamat ponsel ini di Google, yang dipakai server untuk mengirim pengingat. */
object PhoneAddress {
  private val main = Handler(Looper.getMainLooper())
  private var waiting: ((String?) -> Unit)? = null

  /** Kosong bila Google tidak bisa dihubungi. */
  fun ask(answer: (String?) -> Unit) {
    waiting = answer
    try {
      FirebaseMessaging.getInstance().apply {
        isAutoInitEnabled = true
        register().addOnFailureListener { arrived(null) }
      }
    } catch (_: IllegalStateException) {
      // Dibangun tanpa google-services.json.
      arrived(null)
    }
  }

  fun arrived(address: String?) {
    main.post {
      waiting?.invoke(address)
      waiting = null
    }
  }

  fun forget() {
    try {
      FirebaseMessaging.getInstance().apply {
        isAutoInitEnabled = false
        unregister()
      }
    } catch (_: IllegalStateException) {
    }
  }
}

/** Menampilkan pengingat yang dikirim server (mcp/gateway/reminders.ts). */
class NoticeService : FirebaseMessagingService() {
  override fun onRegistered(installationId: String) = PhoneAddress.arrived(installationId)

  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val key = data["key"] ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
      PackageManager.PERMISSION_GRANTED
    ) return

    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH)
    )
    val open = PendingIntent.getActivity(
      this,
      key.hashCode(),
      Intent(this, MainActivity::class.java)
        .putExtra(PAGE, data["path"])
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    NotificationManagerCompat.from(this).notify(
      // Yang terkirim dua kali tidak tampil dua kali.
      key,
      0,
      NotificationCompat.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_bell)
        .setContentTitle(data["title"])
        .setContentText(data["text"])
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_REMINDER)
        .setOnlyAlertOnce(true)
        .setAutoCancel(true)
        .setContentIntent(open)
        .build(),
    )
  }
}
