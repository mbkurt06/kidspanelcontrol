package app.orbit.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import app.orbit.data.Api
import app.orbit.data.Notifier
import app.orbit.data.Store
import app.orbit.data.Vocab

/**
 * Dersler: paneldeki Dersler modülünün aynısı (tek tasarım, tek kod).
 * Sayfa uygulama açılınca arkada önceden yüklenir; Dersler'e geçiş anında olur.
 * Çocuğun cihaz oturumu köprüyle verilir; sayfa yalnız Orbit panel adresinde açılır.
 */
class LearnActivity : ComponentActivity() {
    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Store.init(this)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = 0xFF1A1640.toInt()
            window.navigationBarColor = 0xFF161A2B.toInt()
        }
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        current = this
        web = obtain(this)
        (web.parent as? ViewGroup)?.removeView(web)
        // Görünüm ayarları (renk, arka plan, yazı boyutu) Orbit ile aynı
        Look.init(applicationContext)
        web.evaluateJavascript("window.lxLook && window.lxLook(" + org.json.JSONObject.quote(Look.json(this)) + ")", null)
        // Her açılışta Dersler ana sayfası
        web.evaluateJavascript("if(location.hash.indexOf('#/learn')!==0||location.hash.indexOf('/run/')>0){location.hash='#/learn'}", null)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            // Bir üst ekrana: sayfa karar verir (testte çıkış onayı); Dersler ana sayfasında Orbit'e döner
            override fun handleOnBackPressed() {
                web.evaluateJavascript("window.lxBack ? window.lxBack() : 'exit'") { r -> if (r == null || !r.contains("handled")) finish() }
            }
        })
        setContentView(web)
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    override fun finish() {
        super.finish()
        @Suppress("DEPRECATION") overridePendingTransition(0, 0)
    }

    override fun onDestroy() {
        if (current === this) current = null
        (web.parent as? ViewGroup)?.removeView(web)
        (web.context as? MutableContextWrapper)?.baseContext = applicationContext
        super.onDestroy()
    }

    private class Bridge {
        @JavascriptInterface fun token(): String = runCatching { Api.accessToken() }.getOrDefault("")
        @JavascriptInterface fun close() { current?.let { a -> a.runOnUiThread { a.finish() } } }
        @JavascriptInterface fun look(): String = current?.let { runCatching { Look.json(it) }.getOrNull() } ?: "{}"
        @JavascriptInterface fun openSettings() {
            val a = current ?: return
            a.runOnUiThread {
                a.startActivity(Intent(a, MainActivity::class.java).putExtra(Notifier.EXTRA_SCREEN, Screen.LOOK.name)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                a.finish()
            }
        }
        /** Görev testi: Orbit'in test ekranında açılır */
        @JavascriptInterface fun openTest(runId: String) {
            val a = current ?: return
            a.runOnUiThread {
                Vocab.openRun.value = runId
                a.startActivity(Intent(a, MainActivity::class.java)
                    .putExtra(Notifier.EXTRA_SCREEN, Screen.VOCAB.name)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
                a.finish()
            }
        }
    }

    companion object {
        const val HOST = "orbit-panel-nu.vercel.app"
        const val URL = "https://$HOST/#/learn"
        private const val OFFLINE = "<html><body style='background:#10131F;color:#F2F4FA;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'><div><h2>İnternet yok</h2><p style='color:#A3AAC2'>Dersler için internet bağlantısı gerekiyor.</p></div></body></html>"
        @Volatile private var current: LearnActivity? = null
        private var cached: WebView? = null
        private var failed = false

        /** Uygulama açılınca arkada hazırla (ana iş parçacığında çağrılır) */
        fun prewarm(ctx: Context) { runCatching { obtain(ctx.applicationContext) } }

        @SuppressLint("SetJavaScriptEnabled")
        private fun obtain(ctx: Context): WebView {
            cached?.let { w ->
                (w.context as? MutableContextWrapper)?.baseContext = ctx
                if (failed) { failed = false; w.loadUrl(URL) }
                return w
            }
            val w = WebView(MutableContextWrapper(ctx)).apply {
                setBackgroundColor(0xFF10131F.toInt())
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.setSupportMultipleWindows(false)
                settings.javaScriptCanOpenWindowsAutomatically = false
                addJavascriptInterface(Bridge(), "OrbitDevice")
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                        request.url.host != HOST
                    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                        if (url.startsWith("http") && android.net.Uri.parse(url).host != HOST) view.stopLoading()
                    }
                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                        if (request.isForMainFrame) { failed = true; view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null) }
                    }
                }
                loadUrl(URL)
            }
            cached = w
            return w
        }
    }
}
