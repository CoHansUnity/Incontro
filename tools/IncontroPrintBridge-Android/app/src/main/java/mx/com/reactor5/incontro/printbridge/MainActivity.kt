package mx.com.reactor5.incontro.printbridge

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets

class MainActivity : AppCompatActivity() {

    private lateinit var tvStatus: TextView
    private lateinit var tvFeedback: TextView
    private lateinit var etIp: EditText
    private lateinit var etPort: EditText

    private val statusReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshStatusLabel()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (handleWakeIntent(intent)) {
            return
        }
        setContentView(R.layout.activity_main)

        tvStatus = findViewById(R.id.tv_service_status)
        tvFeedback = findViewById(R.id.tv_feedback)
        etIp = findViewById(R.id.et_printer_ip)
        etPort = findViewById(R.id.et_printer_port)

        etIp.setText(PrinterPrefs.getPrinterIp(this))
        etPort.setText(PrinterPrefs.getPrinterPort(this).toString())

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }

        PrintBridgeService.start(this)

        findViewById<Button>(R.id.btn_restart_service).setOnClickListener {
            saveCurrentInputs()
            PrintBridgeService.restart(this)
            tvFeedback.text = "Servicio reiniciado en 127.0.0.1:5155"
            refreshStatusLabel()
        }

        findViewById<Button>(R.id.btn_test_print).setOnClickListener {
            val (ip, port) = saveCurrentInputs()
            tvFeedback.text = "Enviando ticket de prueba a $ip:$port..."
            Thread {
                try {
                    val bytes = buildTestTicket(ip, port)
                    LocalHttpPrintServer.sendTcpRaw(ip, port, bytes, 3500)
                    runOnUiThread {
                        tvFeedback.text = "OK: Ticket de prueba enviado a $ip:$port (${bytes.size} bytes)"
                    }
                } catch (ex: Exception) {
                    runOnUiThread {
                        tvFeedback.text = "Error al imprimir en $ip:$port: ${ex.message}"
                    }
                }
            }.start()
        }

        refreshStatusLabel()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleWakeIntent(intent)
    }

    private fun handleWakeIntent(incoming: Intent?): Boolean {
        if (incoming?.data?.scheme == "incontroprint") {
            ContextCompat.startForegroundService(
                this,
                Intent(this, PrintBridgeService::class.java)
            )
            finish()
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
            return true
        }
        return false
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(PrintBridgeService.ACTION_STATUS_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(statusReceiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(statusReceiver, filter)
        }
        refreshStatusLabel()
    }

    override fun onStop() {
        unregisterReceiver(statusReceiver)
        super.onStop()
    }

    private fun saveCurrentInputs(): Pair<String, Int> {
        val ip = etIp.text.toString().trim().ifEmpty { PrinterPrefs.DEFAULT_IP }
        val port = etPort.text.toString().trim().toIntOrNull() ?: PrinterPrefs.DEFAULT_PORT
        PrinterPrefs.save(this, ip, port)
        return ip to port
    }

    private fun refreshStatusLabel() {
        val active = PrintBridgeService.isRunning.get()
        tvStatus.text = if (active) {
            "Activo · Escuchando en http://127.0.0.1:5155"
        } else {
            "Detenido"
        }
    }

    private fun buildTestTicket(ip: String, port: Int): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(byteArrayOf(0x1B, 0x40)) // ESC @
        out.write(byteArrayOf(0x1B, 0x61, 0x01)) // Center
        out.write(byteArrayOf(0x1D, 0x21, 0x11)) // Double size
        out.write("INCONTRO POS\n".toByteArray(StandardCharsets.US_ASCII))
        out.write(byteArrayOf(0x1D, 0x21, 0x00)) // Normal
        out.write("--------------------------------\n".toByteArray(StandardCharsets.US_ASCII))
        out.write("PRUEBA PUENTE ANDROID :5155\n".toByteArray(StandardCharsets.US_ASCII))
        out.write("Destino: $ip:$port\n".toByteArray(StandardCharsets.US_ASCII))
        out.write("--------------------------------\n\n\n".toByteArray(StandardCharsets.US_ASCII))
        out.write(byteArrayOf(0x1D, 0x56, 0x01)) // GS V 1 Partial cut
        return out.toByteArray()
    }
}
