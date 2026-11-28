package mx.ajm.finanzas

import android.content.Context
import java.io.File

/** Guarda tus datos en el teléfono (archivo privado de la app) con una copia de seguridad del guardado anterior. */
class Store(ctx: Context) {
    private val dir = ctx.filesDir
    private val main = File(dir, "estado.json")
    private val bak = File(dir, "estado.bak.json")
    private val alarms = File(dir, "avisos.json")
    private val shown = File(dir, "avisos.mostrados")

    @Synchronized fun load(): String {
        for (f in listOf(main, bak)) try { if (f.exists()) { val t = f.readText(); if (t.startsWith("{")) return t } } catch (e: Exception) { }
        return ""
    }

    @Synchronized fun save(json: String) {
        if (!json.startsWith("{")) return
        val tmp = File(dir, "estado.tmp")
        tmp.writeText(json)
        if (main.exists()) main.copyTo(bak, overwrite = true)
        if (!tmp.renameTo(main)) { main.writeText(json); tmp.delete() }
    }

    @Synchronized fun saveAlarms(json: String) = alarms.writeText(json)
    @Synchronized fun alarms(): String = try { if (alarms.exists()) alarms.readText() else "" } catch (e: Exception) { "" }

    @Synchronized fun shownIds(): MutableSet<String> =
        try { if (shown.exists()) shown.readLines().filter { it.isNotBlank() }.toMutableSet() else mutableSetOf() } catch (e: Exception) { mutableSetOf() }
    @Synchronized fun saveShown(ids: Collection<String>) = shown.writeText(ids.toList().takeLast(400).joinToString("\n"))
}
