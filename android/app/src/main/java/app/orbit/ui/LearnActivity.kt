package app.orbit.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import app.orbit.data.Api
import app.orbit.data.Notifier
import app.orbit.data.Store

/**
 * Dersler: paneldeki Dersler modülü (tek tasarım, tek kod), Orbit'in içinde bir sayfa olarak.
 * Sayfa uygulama açılınca arkada yüklenir; Dersler'e geçiş anında olur. Alt menü Orbit'in kendisi.
 * Çocuğun cihaz oturumu köprüyle verilir; sayfa yalnız Orbit panel adresinde açılır.
 */
object LearnWeb {
    const val HOST = "orbit-panel-nu.vercel.app"
    const val URL = "https://$HOST/#/learn"
    private const val OFFLINE = "<html><body style='background:#10131F;color:#F2F4FA;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'><div><h2>İnternet yok</h2><p style='color:#A3AAC2'>Dersler için internet bağlantısı gerekiyor.</p></div></body></html>"
    private var web: WebView? = null
    private var failed = false
    private val main = Handler(Looper.getMainLooper())

    /** Sayfa Orbit alt menüsünün görünüp görünmeyeceğini söyler (ders / test sırasında gizli) */
    var navVisible by mutableStateOf(true)
    var onExit: () -> Unit = {}
    var onSettings: () -> Unit = {}
    var onTasks: () -> Unit = {}
    private var pending: String? = null

    fun prewarm(ctx: Context) { runCatching { obtain(ctx.applicationContext) } }

    /** Gidilecek sayfa: "" (Dersler ana sayfası), "s/math", "test/<run>" … */
    fun go(route: String) {
        navVisible = !(route.startsWith("test/") || route.startsWith("run/"))
        val w = web ?: run { pending = route; return }
        val r = "#/learn" + if (route.isBlank()) "" else "/$route"
        w.evaluateJavascript("location.hash=" + org.json.JSONObject.quote(r), null)
        navVisible = !(route.startsWith("test/") || route.startsWith("run/"))
    }

    /** Geri tuşu: sayfa bir üst ekrana gider; Dersler ana sayfasındaysa onExit */
    fun back() {
        val w = web ?: return onExit()
        w.evaluateJavascript("window.lxBack ? window.lxBack() : 'exit'") { r -> if (r == null || !r.contains("handled")) onExit() }
    }

    fun applyLook(ctx: Context) {
        Look.init(ctx.applicationContext)
        web?.evaluateJavascript("window.lxLook && window.lxLook(" + org.json.JSONObject.quote(Look.json(ctx)) + ")", null)
    }

    private class Bridge(val app: Context) {
        @JavascriptInterface fun token(): String = runCatching { Api.accessToken() }.getOrDefault("")
        @JavascriptInterface fun embedded(): Boolean = true
        @JavascriptInterface fun close() { main.post { onExit() } }
        @JavascriptInterface fun nav(visible: Boolean) { main.post { navVisible = visible } }
        @JavascriptInterface fun look(): String = runCatching { Look.json(app) }.getOrDefault("{}")
        @JavascriptInterface fun openSettings() { main.post { onSettings() } }
        @JavascriptInterface fun openTasks() { main.post { onTasks() } }
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun obtain(ctx: Context): WebView {
        web?.let { w ->
            (w.context as? MutableContextWrapper)?.baseContext = ctx
            if (failed) { failed = false; w.loadUrl(URL) }
            return w
        }
        val w = WebView(MutableContextWrapper(ctx)).apply {
            setBackgroundColor(0x00000000)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportMultipleWindows(false)
            settings.javaScriptCanOpenWindowsAutomatically = false
            overScrollMode = WebView.OVER_SCROLL_NEVER
            addJavascriptInterface(Bridge(ctx.applicationContext), "OrbitDevice")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.url.host != HOST
                override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                    if (url.startsWith("http") && android.net.Uri.parse(url).host != HOST) view.stopLoading()
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (request.isForMainFrame) { failed = true; view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null) }
                }
            }
            loadUrl(URL + (pending?.let { "/$it" } ?: ""))
            pending = null
        }
        web = w
        return w
    }
}

/** Orbit içinde Dersler sayfası */
@Composable
fun LearnPage(modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    AndroidView(
        factory = { c -> LearnWeb.obtain(c).also { (it.parent as? ViewGroup)?.removeView(it); LearnWeb.applyLook(c) } },
        modifier = modifier,
    )
    DisposableEffect(Unit) {
        onDispose {
            val w = LearnWeb.obtain(ctx.applicationContext)
            (w.parent as? ViewGroup)?.removeView(w)
            LearnWeb.navVisible = true
        }
    }
}

/** Eski giriş noktası: Orbit'i Dersler sayfasıyla açar */
class LearnActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        startActivity(Intent(this, MainActivity::class.java).putExtra(Notifier.EXTRA_SCREEN, Screen.LESSONS.name)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }

    companion object {
        fun prewarm(ctx: Context) = LearnWeb.prewarm(ctx)
    }
}
