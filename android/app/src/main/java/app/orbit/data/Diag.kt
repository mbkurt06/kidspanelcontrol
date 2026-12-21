package app.orbit.data

import android.app.ActivityManager
import android.content.Context
import android.util.Log
import app.orbit.BuildConfig
import app.orbit.engine.DayUsage
import app.orbit.engine.KioskNow
import app.orbit.engine.Snapshot
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Tanı kayıtları: telefonun gerçekte ne yaptığı (kilit / tam kilit / süre / engellenen uygulama / hata)
 * orbit.device_diag tablosuna yazılır. Sorun incelenirken "panel ne gösterdi, telefon ne yaptı" buradan okunur.
 * Kayıtlar kuyrukta bekler (internet yoksa kaybolmaz), durum gönderilirken topluca yüklenir. 14 gün tutulur.
 */
object Diag {
    private const val TAG = "OrbitDiag"
    private val lock = Any()
    private const val MAX_QUEUE = 600
    private var lastStateKey: String? = null
    private var lastStateAt = 0L
    private var lastRulesKey: String? = null
    private val lastBlock = HashMap<String, Long>()

    fun log(kind: String, data: JSONObject = JSONObject()) {
        runCatching {
            val row = JSONObject().put("at", Instant.now().toString()).put("kind", kind).put("data", data)
                .put("app_version", BuildConfig.VERSION_NAME)
            synchronized(lock) {
                val p = Store.prefs()
                var a = runCatching { JSONArray(p.getString("diagQueue", "[]")) }.getOrDefault(JSONArray())
                a.put(row)
                // Taşarsa en eskiler atılır
                if (a.length() > MAX_QUEUE) {
                    val b = JSONArray()
                    for (i in a.length() - MAX_QUEUE until a.length()) b.put(a.get(i))
                    a = b
                }
                p.edit().putString("diagQueue", a.toString()).apply()
            }
        }.onFailure { Log.w(TAG, "tanı kaydı yazılamadı", it) }
    }

    fun error(where: String, e: Throwable) = log("error", JSONObject().put("where", where).put("error", e.toString().take(400))
        .put("at", e.stackTrace.take(4).joinToString(" < ") { "${it.fileName}:${it.lineNumber}" }))

    /** Engellenen uygulama: aynı uygulama + sebep en fazla dakikada bir */
    fun block(pkg: String, reason: String) {
        val k = "$pkg|$reason"
        val now = System.currentTimeMillis()
        synchronized(lastBlock) {
            if (now - (lastBlock[k] ?: 0L) < 60_000) return
            lastBlock[k] = now
        }
        log("block", JSONObject().put("pkg", pkg).put("reason", reason))
    }

    /**
     * Her döngüde çağrılır: durum değişince (kilit, tam kilit, bölüm, profil, kilit sebebi) bir kayıt;
     * değişmese de 15 dakikada bir özet (süreler, pil, ekran).
     */
    fun state(
        ctx: Context, snap: Snapshot, usage: DayUsage, kiosk: KioskNow?, lockReason: String?, fg: String?,
        interactive: Boolean, online: Boolean, battery: Int?,
    ) {
        runCatching {
            val am = ctx.getSystemService(ActivityManager::class.java)
            val lockTask = when (am.lockTaskModeState) {
                ActivityManager.LOCK_TASK_MODE_LOCKED -> "locked"
                ActivityManager.LOCK_TASK_MODE_PINNED -> "pinned"
                else -> "none"
            }
            val key = listOf(
                snap.locked, snap.lockUntil, kiosk?.source, kiosk?.name, kiosk?.untilMs, lockTask, lockReason,
                snap.section?.section?.name, snap.activeMode?.name, snap.parentMode, snap.free, online,
            ).joinToString("|")
            val now = System.currentTimeMillis()
            val changed = key != lastStateKey
            if (!changed && now - lastStateAt < 15 * 60_000L) return
            lastStateKey = key
            lastStateAt = now
            val d = JSONObject()
                .put("locked", snap.locked).put("lock_until", snap.lockUntil?.let { Instant.ofEpochMilli(it).toString() })
                .put("kiosk", kiosk?.let { JSONObject().put("source", it.source).put("name", it.name).put("until", it.untilMs?.let { u -> Instant.ofEpochMilli(u).toString() }) })
                .put("lock_task", lockTask).put("lock_reason", lockReason)
                .put("section", snap.section?.section?.name).put("mode", snap.activeMode?.name)
                .put("parent_mode", snap.parentMode).put("free", snap.free)
                .put("remaining_min", snap.remainingSeconds / 60).put("day_left_min", snap.dayLeftSeconds?.let { it / 60 })
                .put("section_left_min", snap.sectionLeftSeconds?.let { it / 60 }).put("pool_left_min", snap.poolLeftSeconds?.let { it / 60 })
                .put("mode_left_min", snap.modeRemainingSeconds?.let { it / 60 })
                .put("used_min", usage.countedSeconds / 60).put("fg", fg).put("screen_on", interactive)
                .put("online", online).put("battery", battery)
            log(if (changed) "state" else "heartbeat", d)
        }.onFailure { Log.w(TAG, "durum özeti", it) }
    }

    /** Kurallar (komutlar / verilen süreler) değişince: telefonun gerçekte elinde olan liste */
    fun rules(rules: app.orbit.engine.Rules) {
        runCatching {
            val cmds = rules.commands.filter { !it.cancelled && it.type != app.orbit.engine.CommandType.RESYNC }
                .sortedByDescending { it.createdAt }.take(10)
            val grants = rules.grants.filter { !it.vault }.sortedByDescending { it.createdAtMs }.take(20)
            val key = cmds.joinToString { it.id } + "/" + grants.joinToString { "${it.id}:${it.minutes}:${it.window}" }
            if (key == lastRulesKey) return
            lastRulesKey = key
            val d = JSONObject()
                .put("commands", JSONArray(cmds.map {
                    JSONObject().put("id", it.id).put("type", it.type.name).put("created", Instant.ofEpochMilli(it.createdAt).toString())
                        .put("until", it.untilAt?.let { u -> Instant.ofEpochMilli(u).toString() }).put("minutes", it.minutes).put("until_open", it.untilOpen)
                }))
                .put("grants", JSONArray(grants.map {
                    JSONObject().put("id", it.id).put("min", it.minutes).put("day", it.validOn?.toString()).put("note", it.note)
                        .put("window", it.window?.let { w -> "${w.start}-${w.end}" }).put("source", it.source)
                }))
            log("rules", d)
        }.onFailure { Log.w(TAG, "kural özeti", it) }
    }

    fun flush() {
        val c = Store.creds ?: return
        val q = synchronized(lock) {
            val a = runCatching { JSONArray(Store.prefs().getString("diagQueue", "[]")) }.getOrDefault(JSONArray())
            if (a.length() == 0) return
            Store.prefs().edit().putString("diagQueue", "[]").apply()
            a
        }
        val rows = JSONArray()
        for (i in 0 until q.length()) rows.put(JSONObject(q.getJSONObject(i).toString()).put("child_id", c.childId))
        runCatching { Api.post("device_diag", rows) }.onFailure {
            Log.w(TAG, "tanı kayıtları gönderilemedi", it)
            synchronized(lock) {
                val cur = runCatching { JSONArray(Store.prefs().getString("diagQueue", "[]")) }.getOrDefault(JSONArray())
                for (i in 0 until cur.length()) q.put(cur.get(i))
                // Uzun süre internetsiz kalırsa en yeniler kalsın
                val b = JSONArray()
                for (i in maxOf(0, q.length() - MAX_QUEUE) until q.length()) b.put(q.get(i))
                Store.prefs().edit().putString("diagQueue", b.toString()).apply()
            }
        }
    }
}
