package mx.com.reactor5.incontro.printbridge

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class LocalHttpPrintServer(
    private val context: Context,
    private val port: Int = 5155
) {
    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var executor: ExecutorService? = null
    private var acceptThread: Thread? = null

    fun start() {
        if (!running.compareAndSet(false, true)) return
        val pool = Executors.newCachedThreadPool()
        executor = pool

        val ss = ServerSocket()
        ss.reuseAddress = true
        ss.bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 50)
        serverSocket = ss

        acceptThread = Thread({
            while (running.get()) {
                try {
                    val client = ss.accept()
                    pool.execute { handleClient(client) }
                } catch (_: Exception) {
                    if (!running.get()) break
                }
            }
        }, "IncontroPrintBridge-Accept").apply {
            isDaemon = true
            start()
        }
    }

    fun stop() {
        running.set(false)
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
        executor?.shutdownNow()
        executor = null
        acceptThread = null
    }

    private fun handleClient(socket: Socket) {
        socket.use { s ->
            s.soTimeout = 5000
            val input = BufferedInputStream(s.getInputStream())
            val output = s.getOutputStream()

            val headerBytes = ByteArrayOutputStream()
            var prev3 = 0
            var prev2 = 0
            var prev1 = 0
            while (true) {
                val b = input.read()
                if (b == -1) return
                headerBytes.write(b)
                if (prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) {
                    break
                }
                prev3 = prev2
                prev2 = prev1
                prev1 = b
                if (headerBytes.size() > 32768) {
                    writeResponse(output, 400, "Bad Request", """{"message":"Header demasiado grande"}""")
                    return
                }
            }

            val headerText = headerBytes.toString(StandardCharsets.US_ASCII.name())
            val lines = headerText.split("\r\n")
            val requestLine = lines.firstOrNull()?.split(" ") ?: return
            if (requestLine.size < 2) return

            val method = requestLine[0].uppercase()
            val path = requestLine[1].substringBefore("?")

            var contentLength = 0
            var requestOrigin: String? = null
            for (line in lines.drop(1)) {
                val idx = line.indexOf(':')
                if (idx <= 0) continue
                val key = line.substring(0, idx).trim().lowercase()
                val value = line.substring(idx + 1).trim()
                if (key == "content-length") {
                    contentLength = value.toIntOrNull() ?: 0
                } else if (key == "origin") {
                    requestOrigin = value
                }
            }

            val bodyBytes = if (contentLength > 0) {
                val buf = ByteArray(contentLength)
                var readTotal = 0
                while (readTotal < contentLength) {
                    val r = input.read(buf, readTotal, contentLength - readTotal)
                    if (r == -1) break
                    readTotal += r
                }
                buf.copyOf(readTotal)
            } else {
                ByteArray(0)
            }

            if (method == "OPTIONS") {
                writeResponse(output, 204, "No Content", "", requestOrigin)
                return
            }

            if (method == "GET" && path == "/health") {
                writeResponse(
                    output,
                    200,
                    "OK",
                    """{"status":"ok","service":"IncontroPrintBridge","port":$port}""",
                    requestOrigin
                )
                return
            }

            if (method == "POST" && (path == "/api/print/raw" || path == "/print/raw")) {
                val bodyStr = String(bodyBytes, StandardCharsets.UTF_8)
                val json = try {
                    JSONObject(bodyStr)
                } catch (_: Exception) {
                    writeResponse(output, 400, "Bad Request", """{"printed":false,"message":"JSON inválido"}""", requestOrigin)
                    return
                }

                val b64 = json.optString("base64", "")
                if (b64.isBlank()) {
                    writeResponse(output, 400, "Bad Request", """{"printed":false,"message":"Base64 requerido"}""", requestOrigin)
                    return
                }

                val ip = json.optString("printerIp", "").trim().ifEmpty { PrinterPrefs.getPrinterIp(context) }
                val targetPort = json.optInt("printerPort", 0).let {
                    if (it in 1..65535) it else PrinterPrefs.getPrinterPort(context)
                }

                val rawBytes = try {
                    Base64.decode(b64, Base64.DEFAULT)
                } catch (_: Exception) {
                    writeResponse(output, 400, "Bad Request", """{"printed":false,"message":"Base64 inválido"}""", requestOrigin)
                    return
                }

                try {
                    sendTcpRaw(ip, targetPort, rawBytes)
                    val okJson = JSONObject().apply {
                        put("printed", true)
                        put("target", "$ip:$targetPort")
                        put("bytes", rawBytes.size)
                    }
                    writeResponse(output, 200, "OK", okJson.toString(), requestOrigin)
                } catch (ex: Exception) {
                    val errJson = JSONObject().apply {
                        put("printed", false)
                        put("target", "$ip:$targetPort")
                        put("message", ex.message ?: "No se pudo conectar con la impresora")
                    }
                    writeResponse(output, 502, "Bad Gateway", errJson.toString(), requestOrigin)
                }
                return
            }

            writeResponse(output, 404, "Not Found", """{"message":"Ruta no encontrada"}""", requestOrigin)
        }
    }

    private fun writeResponse(
        output: OutputStream,
        status: Int,
        reason: String,
        body: String,
        origin: String? = null
    ) {
        val bodyBytes = body.toByteArray(StandardCharsets.UTF_8)
        val allowOrigin = if (!origin.isNullOrBlank()) origin else "*"
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
        sb.append("Access-Control-Allow-Origin: ").append(allowOrigin).append("\r\n")
        sb.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
        sb.append("Access-Control-Allow-Headers: Content-Type\r\n")
        sb.append("Access-Control-Allow-Private-Network: true\r\n")
        sb.append("Connection: close\r\n")
        if (status != 204) {
            sb.append("Content-Type: application/json; charset=utf-8\r\n")
            sb.append("Content-Length: ").append(bodyBytes.size).append("\r\n")
        }
        sb.append("\r\n")
        output.write(sb.toString().toByteArray(StandardCharsets.US_ASCII))
        if (status != 204 && bodyBytes.isNotEmpty()) {
            output.write(bodyBytes)
        }
        output.flush()
    }

    companion object {
        fun sendTcpRaw(ip: String, port: Int, rawBytes: ByteArray, timeoutMs: Int = 3500) {
            Socket().use { tcp ->
                tcp.soTimeout = timeoutMs
                tcp.connect(InetSocketAddress(ip, port), timeoutMs)
                tcp.getOutputStream().use { stream ->
                    stream.write(rawBytes)
                    stream.flush()
                }
            }
        }
    }
}
