package ly.lostfound.lost_found

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The server sends every push on this channel (see backend/src/services/notify.ts).
        // High importance makes match and message alerts pop up on screen.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                "lost_found_default",
                "المفقودات ليبيا",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply { description = "Matches, messages and requests" }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }
}
