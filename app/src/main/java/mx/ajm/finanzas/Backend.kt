package mx.ajm.finanzas

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** El servicio respondió, pero rechazó la operación. */
class ServerError(msg: String) : IOException(msg)

/** Habla con tu servicio de Google (Apps Script) que guarda el respaldo en la hoja y escribe en Google Calendar. */
object Backend {

    fun call(action: String, req: JSONObject): JSONObject {
        val url = req.optString("url")
        if (!url.startsWith("https://script.google.com/")) throw ServerError("Falta la dirección del servicio de Google")
        req.remove("url")
        req.put("action", action)
        val body = req.toString().toByteArray(Charsets.UTF_8)

        val c = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; doOutput = true; instanceFollowRedirects = false
            connectTimeout = 20_000; readTimeout = 120_000
            setRequestProperty("Content-Type", "text/plain; charset=utf-8")
            setFixedLengthStreamingMode(body.size)
        }
        c.outputStream.use { it.write(body) }
        var code = c.responseCode
        var conn = c
        // Apps Script responde con una redirección a googleusercontent.com que se lee con GET
        var hops = 0
        while (code in 300..399 && hops < 5) {
            val loc = conn.getHeaderField("Location") ?: break
            conn.disconnect()
            conn = (URL(loc).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false; connectTimeout = 20_000; readTimeout = 120_000
            }
            code = conn.responseCode; hops++
        }
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        if (code !in 200..299) throw IOException("Google respondió $code")
        val o = try { JSONObject(text) } catch (e: Exception) {
            throw ServerError(if (text.contains("<html", true)) "El servicio no está publicado para \"Cualquier usuario\" o la dirección no es la de /exec" else "Respuesta no válida del servicio")
        }
        if (!o.optBoolean("ok", false)) throw ServerError(o.optString("error", "Error del servicio"))
        return o
    }
}
