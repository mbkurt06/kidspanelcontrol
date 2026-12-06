package app.orbit.data

import android.app.role.RoleManager
import android.content.Context
import android.os.Build
import android.telephony.PhoneNumberUtils
import android.telephony.TelephonyManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Telefon aramaları: panelde seçilen izinli kişiler ve gelen / giden kuralı.
 *  - gelen: all | allowed | off  (allowed = sadece "onu arayabilir" işaretli kişiler)
 *  - giden: all | allowed | off  (acil numaralar her zaman açık)
 * Liste telefonda kayıtlı (internet olmasa da çalışır); engellenen aramalar kuyruğa yazılır, eşitlemede gönderilir.
 */
object Calls {
    private const val TAG = "OrbitCalls"

    data class Contact(val name: String, val number: String, val out: Boolean, val inc: Boolean)
    data class Settings(val out: String, val inc: String, val contacts: List<Contact>)

    fun settings(): Settings {
        val b = runCatching { Store.rulesJson?.let { JSONObject(it) } }.getOrNull()
        val cs = b?.optJSONObject("child")?.optJSONObject("call_settings")
        val arr = b?.optJSONArray("call_contacts") ?: JSONArray()
        val list = (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            val n = o.optString("number").takeIf { it.isNotBlank() } ?: return@mapNotNull null
            Contact(o.optString("name"), n, o.optBoolean("call_out", true), o.optBoolean("call_in", true))
        }
        return Settings(cs?.optString("out")?.ifBlank { null } ?: "all", cs?.optString("in")?.ifBlank { null } ?: "all", list)
    }

    /** Numaraları karşılaştırmak için: sadece rakamlar, son 9 hane (ülke kodu / 0 farkı önemsiz) */
    fun key(n: String?): String = n.orEmpty().filter { it.isDigit() }.takeLast(9)

    fun contactFor(number: String?, s: Settings = settings()): Contact? {
        val k = key(number)
        if (k.length < 5) return null
        return s.contacts.firstOrNull { key(it.number) == k }
    }

    fun isEmergency(ctx: Context, number: String?): Boolean {
        val n = number.orEmpty()
        if (n.isBlank()) return false
        return runCatching {
            if (Build.VERSION.SDK_INT >= 29) ctx.getSystemService(TelephonyManager::class.java).isEmergencyNumber(n)
            else @Suppress("DEPRECATION") PhoneNumberUtils.isEmergencyNumber(n)
        }.getOrDefault(n in setOf("112", "110", "911", "155", "156", "999"))
    }

    fun allowIncoming(number: String?): Boolean {
        val s = settings()
        return when (s.inc) {
            "off" -> false
            "allowed" -> contactFor(number, s)?.inc == true
            else -> true
        }
    }

    fun allowOutgoing(ctx: Context, number: String?): Boolean {
        if (isEmergency(ctx, number)) return true
        val s = settings()
        return when (s.out) {
            "off" -> false
            "allowed" -> contactFor(number, s)?.out == true
            else -> true
        }
    }

    /** Kısıt açıksa ama Android izni (rol) verilmemişse telefonda uyarı gösterilir */
    fun needsScreening(): Boolean = settings().inc != "all"
    fun needsRedirect(): Boolean = settings().out != "all"

    fun hasRole(ctx: Context, role: String): Boolean =
        Build.VERSION.SDK_INT >= 29 && runCatching { ctx.getSystemService(RoleManager::class.java).isRoleHeld(role) }.getOrDefault(false)

    fun missingRoles(ctx: Context): List<String> {
        if (Build.VERSION.SDK_INT < 29) return emptyList()
        val out = mutableListOf<String>()
        if (needsScreening() && !hasRole(ctx, RoleManager.ROLE_CALL_SCREENING)) out += RoleManager.ROLE_CALL_SCREENING
        if (needsRedirect() && !hasRole(ctx, RoleManager.ROLE_CALL_REDIRECTION)) out += RoleManager.ROLE_CALL_REDIRECTION
        return out
    }

    fun caps(ctx: Context): JSONObject = JSONObject()
        .put("call_screening", Build.VERSION.SDK_INT >= 29 && hasRole(ctx, RoleManager.ROLE_CALL_SCREENING))
        .put("call_redirect", Build.VERSION.SDK_INT >= 29 && hasRole(ctx, RoleManager.ROLE_CALL_REDIRECTION))
        .put("location", Locator.permitted(ctx))

    // ── Kayıt kuyruğu ──
    private val lock = Any()

    fun record(direction: String, number: String?, status: String) {
        val c = contactFor(number)
        val o = JSONObject().put("at", Instant.now().toString()).put("direction", direction)
            .put("number", number ?: JSONObject.NULL).put("name", c?.name ?: JSONObject.NULL).put("status", status)
        synchronized(lock) {
            val q = runCatching { JSONArray(Store.prefs().getString("callQueue", "[]")) }.getOrDefault(JSONArray())
            q.put(o)
            while (q.length() > 200) q.remove(0)
            Store.prefs().edit().putString("callQueue", q.toString()).apply()
        }
        Thread { runCatching { flush() } }.start()
    }

    /** Kuyruktaki aramaları gönderir (eşitlemede ve her kayıtta) */
    fun flush() {
        val c = Store.creds ?: return
        val q = synchronized(lock) {
            val a = runCatching { JSONArray(Store.prefs().getString("callQueue", "[]")) }.getOrDefault(JSONArray())
            if (a.length() == 0) return
            Store.prefs().edit().putString("callQueue", "[]").apply()
            a
        }
        runCatching {
            val rows = JSONArray()
            for (i in 0 until q.length()) rows.put(JSONObject(q.getJSONObject(i).toString()).put("child_id", c.childId))
            Api.post("call_log?on_conflict=child_id,at,direction,number", rows, upsert = true)
            for (i in 0 until q.length()) {
                val r = q.getJSONObject(i)
                if (r.optString("status") != "blocked") continue
                Api.post("events", JSONObject().put("family_id", c.familyId).put("child_id", c.childId).put("type", "call_blocked")
                    .put("payload", JSONObject().put("direction", r.optString("direction")).put("number", r.opt("number")).put("name", r.opt("name"))))
            }
        }.onFailure {
            Log.w(TAG, "arama kaydı gönderilemedi", it)
            // Geri koy: sonra yeniden denenir
            synchronized(lock) {
                val cur = runCatching { JSONArray(Store.prefs().getString("callQueue", "[]")) }.getOrDefault(JSONArray())
                for (i in 0 until cur.length()) q.put(cur.get(i))
                Store.prefs().edit().putString("callQueue", q.toString()).apply()
            }
        }
    }

    /** Telefonun arama geçmişinden son aramalar (izin varsa): panelde geçmiş görünsün */
    fun reportHistory(ctx: Context) {
        val c = Store.creds ?: return
        if (ctx.checkSelfPermission(android.Manifest.permission.READ_CALL_LOG) != android.content.pm.PackageManager.PERMISSION_GRANTED) return
        val last = Store.prefs().getLong("callHistAt", System.currentTimeMillis() - 2 * 24 * 3600_000L)
        val rows = JSONArray()
        var newest = last
        runCatching {
            ctx.contentResolver.query(
                android.provider.CallLog.Calls.CONTENT_URI,
                arrayOf(android.provider.CallLog.Calls.NUMBER, android.provider.CallLog.Calls.DATE, android.provider.CallLog.Calls.DURATION, android.provider.CallLog.Calls.TYPE),
                "${android.provider.CallLog.Calls.DATE} > ?", arrayOf(last.toString()), "${android.provider.CallLog.Calls.DATE} ASC",
            )?.use { cur ->
                while (cur.moveToNext()) {
                    val num = cur.getString(0)
                    val at = cur.getLong(1)
                    val dur = cur.getLong(2)
                    val type = cur.getInt(3)
                    newest = maxOf(newest, at)
                    val dir = if (type == android.provider.CallLog.Calls.OUTGOING_TYPE) "out" else "in"
                    val st = when (type) {
                        android.provider.CallLog.Calls.MISSED_TYPE -> "missed"
                        android.provider.CallLog.Calls.REJECTED_TYPE, android.provider.CallLog.Calls.BLOCKED_TYPE -> "rejected"
                        else -> "ok"
                    }
                    rows.put(JSONObject().put("child_id", c.childId).put("at", Instant.ofEpochMilli(at).toString()).put("direction", dir)
                        .put("number", num ?: JSONObject.NULL).put("name", contactFor(num)?.name ?: JSONObject.NULL)
                        .put("duration_sec", dur.toInt()).put("status", st))
                }
            }
        }.onFailure { Log.w(TAG, "arama geçmişi okunamadı", it); return }
        if (rows.length() == 0) return
        runCatching {
            Api.post("call_log?on_conflict=child_id,at,direction,number", rows, upsert = true)
            Store.prefs().edit().putLong("callHistAt", newest).apply()
        }.onFailure { Log.w(TAG, "arama geçmişi gönderilemedi", it) }
    }
}
