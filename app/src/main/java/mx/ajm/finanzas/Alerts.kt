package mx.ajm.finanzas

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Avisos del teléfono. La interfaz manda la lista de los próximos 35 días (pagos, cortes, quincena,
 * gastos del día, revisión del domingo); aquí se programa una alarma para el siguiente y, al sonar,
 * se muestran los que ya tocan y se programa el que sigue.
 */
object Alerts {
    const val CH = "avisos_finanzas"
    const val ACTION = "mx.ajm.finanzas.AVISO"
    private val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US)
    private val day = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    fun channels(ctx: Context) {
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CH, "Pagos y recordatorios", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Pagos del día, cortes de tarjeta, quincena, anotar gastos y revisión semanal"
            })
    }

    fun notify(ctx: Context, id: Int, title: String, text: String, kind: String) {
        channels(ctx)
        val open = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("kind", kind)
        }
        val pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(ctx, CH)
            .setSmallIcon(R.drawable.ic_stat)
            .setColor(0xFF1E7A55.toInt())
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        try { NotificationManagerCompat.from(ctx).notify(id, n) } catch (e: SecurityException) { }
    }

    private fun parse(s: String): Long = try { fmt.parse(s)?.time ?: 0L } catch (e: Exception) { 0L }

    private fun items(ctx: Context): Pair<JSONArray, Set<String>> {
        val raw = Store(ctx).alarms()
        if (raw.isBlank()) return JSONArray() to emptySet()
        return try {
            val o = JSONObject(raw)
            val ok = o.optJSONArray("ok") ?: JSONArray()
            o.optJSONArray("avisos")!! to (0 until ok.length()).map { ok.getString(it) }.toSet()
        } catch (e: Exception) { JSONArray() to emptySet() }
    }

    /** Programa la alarma del siguiente aviso que aún no se muestra. */
    fun schedule(ctx: Context) {
        val (list, _) = items(ctx)
        val shown = Store(ctx).shownIds()
        val now = System.currentTimeMillis()
        var next = Long.MAX_VALUE
        for (i in 0 until list.length()) {
            val a = list.getJSONObject(i)
            val t = parse(a.optString("at"))
            if (t > now && t < next && a.optString("id") !in shown) next = t
        }
        val am = ctx.getSystemService(AlarmManager::class.java)
        val pi = PendingIntent.getBroadcast(ctx, 1, Intent(ctx, AlarmReceiver::class.java).setAction(ACTION),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        am.cancel(pi)
        if (next == Long.MAX_VALUE) return
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
    }

    /** Muestra los avisos que ya tocan (hasta 6 horas de retraso, por si el teléfono estaba apagado). */
    fun fire(ctx: Context) {
        val (list, ok) = items(ctx)
        val store = Store(ctx)
        val shown = store.shownIds()
        val now = System.currentTimeMillis()
        for (i in 0 until list.length()) {
            val a = list.getJSONObject(i)
            val id = a.optString("id")
            val t = parse(a.optString("at"))
            if (id in shown || t == 0L || t > now + 60_000 || t < now - 6 * 3_600_000L) continue
            shown += id
            val kind = a.optString("kind")
            val fecha = a.optString("at").take(10)
            // "Solo si no anoté nada": si ese día ya hay gastos (o marcaste que no gastaste), no se avisa
            if (kind == "gastos" && a.optString("modo") != "siempre" && fecha in ok) continue
            notify(ctx, id.hashCode(), a.optString("titulo"), a.optString("texto"), kind)
        }
        store.saveShown(shown)
        schedule(ctx)
    }

    fun today(): String = day.format(Date())
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) { Alerts.fire(ctx) }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) { Alerts.schedule(ctx) }
}
