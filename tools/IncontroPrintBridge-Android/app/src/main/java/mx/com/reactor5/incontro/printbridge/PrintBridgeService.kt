package mx.com.reactor5.incontro.printbridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import java.util.concurrent.atomic.AtomicBoolean

class PrintBridgeService : Service() {
    private var server: LocalHttpPrintServer? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFICATION_ID, buildNotification())
        if (server == null) {
            server = LocalHttpPrintServer(applicationContext, 5155).apply { start() }
        }
        isRunning.set(true)
        sendBroadcast(Intent(ACTION_STATUS_CHANGED).setPackage(packageName))
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning.set(false)
        server?.stop()
        server = null
        sendBroadcast(Intent(ACTION_STATUS_CHANGED).setPackage(packageName))
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Incontro Impresión",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Mantiene activo el puente de impresión térmica en el puerto 5155"
            }
            mgr.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pending = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Incontro Impresión Activa")
            .setContentText("Puerto 5155 listo para tickets ESC/POS")
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setOngoing(true)
            .setContentIntent(pending)
            .build()
    }

    companion object {
        const val CHANNEL_ID = "incontro_print_bridge_channel"
        const val NOTIFICATION_ID = 5155
        const val ACTION_STATUS_CHANGED = "mx.com.reactor5.incontro.printbridge.STATUS_CHANGED"
        val isRunning = AtomicBoolean(false)

        fun start(context: Context) {
            val intent = Intent(context, PrintBridgeService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun restart(context: Context) {
            context.stopService(Intent(context, PrintBridgeService::class.java))
            start(context)
        }
    }
}
