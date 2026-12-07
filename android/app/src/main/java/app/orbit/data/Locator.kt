package app.orbit.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.util.Log
import app.orbit.device.Policy
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.Executors

/**
 * Konum: 5 dakikada bir (hareket etmiyorsa da), panelden "Şimdi bul" ile anında, "Canlı izle" ile 10 dk boyunca 10 sn'de bir.
 * İnternet yoksa konumlar kuyrukta bekler, bağlanınca gönderilir.
 */
object Locator {
    private const val TAG = "OrbitLocator"
    private const val EVERY_MS = 5 * 60_000L
    private const val LIVE_EVERY_MS = 10_000L
    private val exec = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var lastAt = 0L
    @Volatile private var busy = false
    @Volatile var liveUntil = 0L
        private set

    fun permitted(ctx: Context): Boolean =
        ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /** Telefon yöneticisi olarak izinleri kendine verir (bir kez) */
    fun ensurePermissions(ctx: Context) {
        val perms = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 29) perms += Manifest.permission.ACCESS_BACKGROUND_LOCATION
        perms += Manifest.permission.READ_CALL_LOG
        perms += Manifest.permission.READ_PHONE_STATE
        for (p in perms) if (ctx.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) runCatching { Policy.grantSelf(ctx, p) }
        if (Policy.isOwner(ctx)) runCatching { Policy.enableLocation(ctx) }
    }

    /** Servisin döngüsünden çağrılır: zamanı geldiyse konum alır */
    fun tick(ctx: Context, battery: Int?) {
        val now = System.currentTimeMillis()
        val live = now < liveUntil
        if (now - lastAt < (if (live) LIVE_EVERY_MS else EVERY_MS)) return
        locate(ctx, if (live) "live" else "auto", battery)
    }

    /** Panelden "Şimdi bul" / "Canlı izle" */
    private val handled = java.util.Collections.synchronizedSet(mutableSetOf<String>())

    fun command(ctx: Context, payload: JSONObject, id: String? = null) {
        if (id != null && !handled.add(id)) return
        val mode = payload.optString("locate")
        if (mode == "live") liveUntil = System.currentTimeMillis() + payload.optLong("minutes", 10).coerceIn(1, 30) * 60_000L
        if (mode == "stop") { liveUntil = 0L; return }
        locate(ctx, if (mode == "live") "live" else "now", null)
    }

    private fun locate(ctx: Context, source: String, battery: Int?) {
        if (busy) return
        if (!permitted(ctx)) { ensurePermissions(ctx); if (!permitted(ctx)) return }
        busy = true
        lastAt = System.currentTimeMillis()
        val lm = ctx.getSystemService(LocationManager::class.java)
        val provider = when {
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER) && source != "auto" -> LocationManager.GPS_PROVIDER
            lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
            Build.VERSION.SDK_INT >= 31 && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER) -> LocationManager.FUSED_PROVIDER
            else -> null
        }
        if (provider == null) { busy = false; ensurePermissions(ctx); return }
        val done = java.util.concurrent.atomic.AtomicBoolean(false)
        fun finish(l: Location?) {
            if (!done.compareAndSet(false, true)) return
            busy = false
            val best = l ?: runCatching { lm.getLastKnownLocation(provider) }.getOrNull()
            if (best != null) enqueue(best, source, battery ?: batteryOf(ctx))
            exec.execute { runCatching { flush() } }
        }
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                val cancel = CancellationSignal()
                lm.getCurrentLocation(provider, cancel, exec) { finish(it) }
                main.postDelayed({ if (!done.get()) { cancel.cancel(); finish(null) } }, 30_000)
            } else {
                @Suppress("DEPRECATION")
                lm.requestSingleUpdate(provider, { finish(it) }, Looper.getMainLooper())
                main.postDelayed({ finish(null) }, 30_000)
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "konum izni yok", e); busy = false
        } catch (e: Exception) {
            Log.w(TAG, "konum alınamadı", e); busy = false
        }
    }

    private fun batteryOf(ctx: Context): Int? = runCatching {
        ctx.getSystemService(android.os.BatteryManager::class.java).getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY)
    }.getOrNull()

    private val lock = Any()

    private fun enqueue(l: Location, source: String, battery: Int?) {
        // Çok eski "son bilinen" konum gönderilmez
        if (System.currentTimeMillis() - l.time > 30 * 60_000L && source == "auto") return
        val o = JSONObject().put("at", Instant.ofEpochMilli(l.time).toString()).put("lat", l.latitude).put("lng", l.longitude)
            .put("accuracy", if (l.hasAccuracy()) l.accuracy.toDouble() else JSONObject.NULL)
            .put("battery", battery ?: JSONObject.NULL).put("source", source)
        synchronized(lock) {
            val q = runCatching { JSONArray(Store.prefs().getString("locQueue", "[]")) }.getOrDefault(JSONArray())
            q.put(o)
            while (q.length() > 300) q.remove(0)
            Store.prefs().edit().putString("locQueue", q.toString()).apply()
        }
    }

    /** Kuyruktaki konumları gönderir */
    fun flush() {
        val c = Store.creds ?: return
        val q = synchronized(lock) {
            val a = runCatching { JSONArray(Store.prefs().getString("locQueue", "[]")) }.getOrDefault(JSONArray())
            if (a.length() == 0) return
            Store.prefs().edit().putString("locQueue", "[]").apply()
            a
        }
        val rows = JSONArray()
        for (i in 0 until q.length()) rows.put(JSONObject(q.getJSONObject(i).toString()).put("child_id", c.childId))
        runCatching { Api.post("child_locations", rows) }.onFailure {
            Log.w(TAG, "konum gönderilemedi", it)
            synchronized(lock) {
                val cur = runCatching { JSONArray(Store.prefs().getString("locQueue", "[]")) }.getOrDefault(JSONArray())
                for (i in 0 until cur.length()) q.put(cur.get(i))
                Store.prefs().edit().putString("locQueue", q.toString()).apply()
            }
        }
    }
}
