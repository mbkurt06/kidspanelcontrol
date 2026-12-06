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

    data class Contact(val name: String, val number: String, val list: String)
    /** in / out: all | lists | off; listeler: seçili arama listelerinin id'leri (tam kilitte ayrı seçilebilir) */
    data class Settings(val out: String, val inc: String, val outLists: Set<String>, val inLists: Set<String>,
                        val kioskOut: Set<String>?, val kioskIn: Set<String>?, val contacts: List<Contact>)

    /** Tam kilit açık mı (OrbitService her turda yazar) */
    @Volatile var kioskActive = false

    private fun ids(a: JSONArray?): Set<String> = (0 until (a?.length() ?: 0)).mapNotNull { a!!.optString(it).takeIf { s -> s.isNotBlank() } }.toSet()

    fun settings(): Settings {
        val b = runCatching { Store.rulesJson?.let { JSONObject(it) } }.getOrNull()
        val cs = b?.optJSONObject("child")?.optJSONObject("call_settings")
        val arr = b?.optJSONArray("call_members") ?: JSONArray()
        val list = (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            val n = o.optString("number").takeIf { it.isNotBlank() } ?: return@mapNotNull null
            Contact(o.optString("name"), n, o.optString("list_id"))
        }
        fun mode(k: String) = (cs?.optString(k)?.ifBlank { null } ?: "all").let { if (it == "allowed") "lists" else it }
        return Settings(
            mode("out"), mode("in"), ids(cs?.optJSONArray("out_lists")), ids(cs?.optJSONArray("in_lists")),
            cs?.optJSONArray("kiosk_out_lists")?.let { ids(it) }, cs?.optJSONArray("kiosk_in_lists")?.let { ids(it) }, list,
        )
    }

    /** Numaraları karşılaştırmak için: sadece rakamlar, son 9 hane (ülke kodu / 0 farkı önemsiz) */
    fun key(n: String?): String = n.orEmpty().filter { it.isDigit() }.takeLast(9)

    /** Numara bu listelerden birinde mi (lists boşsa: herhangi bir listede mi) */
    fun contactFor(number: String?, s: Settings = settings(), lists: Set<String>? = null): Contact? {
        val k = key(number)
        if (k.length < 5) return null
        return s.contacts.firstOrNull { key(it.number) == k && (lists == null || it.list in lists) }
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
            "lists" -> contactFor(number, s, (if (kioskActive) s.kioskIn else null) ?: s.inLists) != null
            else -> true
        }
    }

    fun allowOutgoing(ctx: Context, number: String?): Boolean {
        if (isEmergency(ctx, number)) return true
        val s = settings()
        return when (s.out) {
            "off" -> false
            "lists" -> contactFor(number, s, (if (kioskActive) s.kioskOut else null) ?: s.outLists) != null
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

    /** Çocuğun rehberi panele (sadece değişince): "Rehberden seç" için */
    fun reportContacts(ctx: Context) {
        val c = Store.creds ?: return
        if (ctx.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            runCatching { app.orbit.device.Policy.grantSelf(ctx, android.Manifest.permission.READ_CONTACTS) }
            if (ctx.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != android.content.pm.PackageManager.PERMISSION_GRANTED) return
        }
        val last = Store.prefs().getLong("contactsAt", 0L)
        if (System.currentTimeMillis() - last < 30 * 60_000L) return
        val rows = JSONArray()
        val seen = HashSet<String>()
        runCatching {
            ctx.contentResolver.query(
                android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER),
                null, null, "${android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC",
            )?.use { cur ->
                while (cur.moveToNext() && rows.length() < 2000) {
                    val name = cur.getString(0) ?: continue
                    val num = cur.getString(1) ?: continue
                    if (!seen.add(name + "|" + key(num))) continue
                    rows.put(JSONObject().put("child_id", c.childId).put("name", name).put("number", num))
                }
            }
        }.onFailure { Log.w(TAG, "rehber okunamadı", it); return }
        val hash = rows.toString().hashCode().toString()
        Store.prefs().edit().putLong("contactsAt", System.currentTimeMillis()).apply()
        if (hash == Store.prefs().getString("contactsHash", null)) return
        runCatching {
            Api.delete("child_contacts?child_id=eq.${c.childId}")
            if (rows.length() > 0) Api.post("child_contacts", rows)
            Store.prefs().edit().putString("contactsHash", hash).apply()
        }.onFailure { Log.w(TAG, "rehber gönderilemedi", it) }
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
