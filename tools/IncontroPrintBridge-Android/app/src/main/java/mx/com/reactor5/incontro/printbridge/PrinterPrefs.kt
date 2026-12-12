package mx.com.reactor5.incontro.printbridge

import android.content.Context

object PrinterPrefs {
    private const val PREFS_NAME = "incontro_print_bridge_prefs"
    private const val KEY_IP = "printer_ip"
    private const val KEY_PORT = "printer_port"

    const val DEFAULT_IP = "192.168.1.200"
    const val DEFAULT_PORT = 9100

    fun getPrinterIp(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_IP, DEFAULT_IP)?.trim().takeUnless { it.isNullOrEmpty() } ?: DEFAULT_IP
    }

    fun getPrinterPort(context: Context): Int {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val p = prefs.getInt(KEY_PORT, DEFAULT_PORT)
        return if (p in 1..65535) p else DEFAULT_PORT
    }

    fun save(context: Context, ip: String, port: Int) {
        val cleanIp = ip.trim().ifEmpty { DEFAULT_IP }
        val cleanPort = if (port in 1..65535) port else DEFAULT_PORT
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_IP, cleanIp)
            .putInt(KEY_PORT, cleanPort)
            .apply()
    }
}
