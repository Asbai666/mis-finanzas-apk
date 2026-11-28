package mx.ajm.finanzas

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.lang.ref.WeakReference

class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private lateinit var store: Store
    private var permCb = 0
    private var ready = false

    private val askNotif = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        reply(permCb, JSONObject().put("ok", true).put("notifications", granted))
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        Alerts.channels(this)

        web = WebView(this)
        current = WeakReference(this)
        setContentView(web)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            textZoom = 100
        }
        // la interfaz tiene su propio tema claro
        if (Build.VERSION.SDK_INT >= 33) web.settings.isAlgorithmicDarkeningAllowed = false
        else if (Build.VERSION.SDK_INT >= 29) web.settings.forceDark = android.webkit.WebSettings.FORCE_DARK_OFF
        web.setBackgroundColor(0xFFEDF1EC.toInt())
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String) { ready = true; handleIntent(intent) }
        }
        web.addJavascriptInterface(Bridge(), "Android")
        web.loadUrl("file:///android_asset/index.html")

        // la primera vez pide permiso de notificaciones (Android 13+)
        if (Build.VERSION.SDK_INT >= 33 && !hasNotif() && savedInstanceState == null) askNotif.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); if (ready) handleIntent(intent) }

    override fun onResume() {
        super.onResume(); current = WeakReference(this)
        if (ready) emit("resume", JSONObject())
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript("window.onBack ? window.onBack() : false") { r ->
            if (r != "true") @Suppress("DEPRECATION") super.onBackPressed()
        }
    }

    private fun handleIntent(i: Intent?) {
        val k = i?.getStringExtra("kind") ?: return
        i?.removeExtra("kind")
        web.postDelayed({ emit("open", JSONObject().put("kind", k)) }, 300)
    }

    private fun hasNotif() = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun reply(cb: Int, o: JSONObject) {
        if (cb == 0) return
        runOnUiThread { web.evaluateJavascript("window.__cb($cb, ${JSONObject.quote(o.toString())})", null) }
    }

    inner class Bridge {
        @JavascriptInterface fun load(): String = store.load()

        @JavascriptInterface fun save(json: String) { store.save(json) }

        @JavascriptInterface fun setAlarms(json: String) {
            store.saveAlarms(json); Alerts.schedule(this@MainActivity)
        }

        @JavascriptInterface fun sync(cb: Int, action: String, json: String) {
            lifecycleScope.launch {
                try {
                    val r = withContext(Dispatchers.IO) { Backend.call(action, JSONObject(json)) }
                    reply(cb, r.put("ok", true))
                } catch (e: Throwable) {
                    val net = e is java.io.IOException && e !is ServerError
                    reply(cb, JSONObject().put("ok", false).put("net", net)
                        .put("error", if (net) "Sin conexión con Google: se respalda cuando haya señal" else (e.message ?: e.javaClass.simpleName)))
                }
            }
        }

        @JavascriptInterface fun permissions(cb: Int) = runOnUiThread {
            if (hasNotif()) reply(cb, JSONObject().put("ok", true).put("notifications", true))
            else { permCb = cb; askNotif.launch(Manifest.permission.POST_NOTIFICATIONS) }
        }

        @JavascriptInterface fun testAlert(cb: Int) {
            Alerts.notify(this@MainActivity, 999, "Así se ven tus avisos", "Hoy toca pagar: ejemplo de recordatorio de Mis Finanzas.", "pagar")
            reply(cb, JSONObject().put("ok", true))
        }
    }

    companion object {
        private var current: WeakReference<MainActivity>? = null

        /** Envía un aviso a la interfaz si la app está abierta. */
        fun emit(type: String, data: JSONObject) {
            val a = current?.get() ?: return
            a.runOnUiThread {
                if (!a.isFinishing) a.web.evaluateJavascript(
                    "window.onNative && window.onNative(${JSONObject.quote(type)}, ${JSONObject.quote(data.toString())})", null)
            }
        }
    }
}
