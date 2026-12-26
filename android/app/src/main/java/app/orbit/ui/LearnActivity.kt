package app.orbit.ui

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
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

/**
 * Dersler: paneldeki Dersler modülünün aynısı (tek tasarım, tek kod).
 * Çocuğun cihaz oturumu köprüyle verilir; sayfa yalnız Orbit panel adresinde açılır.
 */
class LearnActivity : ComponentActivity() {
    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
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
        web = WebView(this).apply {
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
                    if (android.net.Uri.parse(url).host != HOST) view.stopLoading()
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (request.isForMainFrame) view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null)
                }
            }
        }
        web.loadUrl(URL)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { if (web.canGoBack()) web.goBack() else finish() }
        })
        setContentView(web)
    }

    override fun onDestroy() {
        runCatching { web.destroy() }
        super.onDestroy()
    }

    inner class Bridge {
        @JavascriptInterface fun token(): String = runCatching { Api.accessToken() }.getOrDefault("")
        @JavascriptInterface fun close() = runOnUiThread { finish() }
        @JavascriptInterface fun openTasks() = runOnUiThread {
            startActivity(Intent(this@LearnActivity, MainActivity::class.java)
                .putExtra(Notifier.EXTRA_SCREEN, Screen.TASKS.name)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
            finish()
        }
    }

    companion object {
        const val HOST = "orbit-panel-nu.vercel.app"
        const val URL = "https://$HOST/#/learn"
        private const val OFFLINE = "<html><body style='background:#10131F;color:#F2F4FA;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'><div><h2>İnternet yok</h2><p style='color:#A3AAC2'>Dersler için internet bağlantısı gerekiyor.</p></div></body></html>"
    }
}
