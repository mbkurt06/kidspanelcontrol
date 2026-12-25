package app.orbit.data

import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.util.Locale

/** Görev testi sürüyor: telefon Orbit'e kilitlenir (aramalar açık); "Çık" ya da teslimle kalkar */
object TestLock {
    @Volatile var runId: String? = null
        set(v) { if (v != field) { sinceMs = System.currentTimeMillis(); lifted = false }; field = v }
    /** Kilidin başladığı an; bundan sonra ebeveyn elle süre verir / kilidi açarsa test kilidi kalkar */
    @Volatile var sinceMs: Long = 0L
        private set
    @Volatile var lifted: Boolean = false
}

/** Kelime dersi dili: fr (Fransızca) | en (İngilizce). Kartlardaki "fr" alanı yabancı kelimedir. */
object Lang {
    val code = androidx.compose.runtime.mutableStateOf("fr")
    val fr: Boolean get() = code.value != "en"
    val flag: String get() = if (fr) "🇫🇷" else "🇬🇧"
    val name: String get() = if (fr) "Fransızca" else "İngilizce"
    /** Fransızcası / İngilizcesi */
    val gen: String get() = if (fr) "Fransızcası" else "İngilizcesi"
    val acc: String get() = if (fr) "Fransızcasını" else "İngilizcesini"
    val dat: String get() = if (fr) "Fransızcaya" else "İngilizceye"
    val ins: String get() = if (fr) "Fransızcasıyla" else "İngilizcesiyle"
    val locale: Locale get() = if (fr) Locale.FRENCH else Locale.ENGLISH
    val example: String get() = if (fr) "le chat - die Katze" else "the cat - die Katze"
}

/**
 * Kelime kartları (Fransızca – Almanca).
 * Desteler ailede ortak; her çocuk istediği desteyi çalışma alanına alır. İlerleme çocuğa özel (aralıklı tekrar kutuları).
 * Çevrimdışı da çalışır: son liste saklanır, bitmiş çalışmalar internet gelince gönderilir.
 */
data class VCard(
    val id: String, val fr: String, val de: String, val ex: String?, val mine: Boolean,
    val box: Int, val due: LocalDate?, val right: Int, val wrong: Int, val opt: Boolean = false,
    val last: java.time.Instant? = null,
) {
    val isNew get() = box == 0
    val learned get() = box >= 4
    /** Zorlandığı kelime: yanlışı var ve henüz oturmamış */
    val hard get() = wrong > 0 && (box <= 2 || wrong >= right)
    fun dueOn(day: LocalDate) = !isNew && (due == null || !due.isAfter(day))
    /** Akıllı seçim grubu: hard | due | learning | stale | known | new */
    fun cat(day: LocalDate): String = when {
        isNew -> "new"
        hard -> "hard"
        due != null && !due.isAfter(day) -> "due"
        box >= 4 && last != null && last.isBefore(java.time.Instant.now().minusSeconds(14 * 86400L)) -> "stale"
        box >= 4 -> "known"
        else -> "learning"
    }
}

/** Kitaptaki örnek / diyalog cümlesi */
data class VSent(val id: String, val fr: String, val de: String)

data class VDeck(
    val id: String, val name: String, val mine: Boolean, val by: String, val study: Boolean, val cards: List<VCard>,
    val book: String? = null, val unit: Int? = null, val sentences: List<VSent> = emptyList(),
) {
    /** "Découvertes 1 · Unité 3 · L'anniversaire de Jules" → ("Unité 3", "L'anniversaire de Jules") */
    val shortName: Pair<String, String> get() {
        val parts = name.split(" · ")
        return if (book != null && parts.size >= 3) parts[1] to parts.drop(2).joinToString(" · ") else name to ""
    }
}

data class VSettings(val direction: String = "fr_de", val dailyGoal: Int = 20, val allowClosed: Boolean = true)

data class VStats(val seconds: Int = 0, val questions: Int = 0, val right: Int = 0, val wrong: Int = 0)
data class VRecent(val at: String, val method: String, val source: String, val decks: List<String>, val cards: Int, val known: Int, val wrong: List<String>)

data class VState(
    val settings: VSettings, val today: LocalDate, val doneToday: Int, val decks: List<VDeck>,
    val stats: VStats = VStats(), val recent: List<VRecent> = emptyList(),
) {
    fun card(id: String) = decks.firstNotNullOfOrNull { d -> d.cards.firstOrNull { it.id == id } }
    fun sentence(id: String) = decks.firstNotNullOfOrNull { d -> d.sentences.firstOrNull { it.id == id } }
}

/** Bir soru: yöntem (flip | write | quiz | match | build | sentence), kelime ya da cümle, yön (fr_de = Fransızca sorulur) */
data class VQ(
    val method: String, val card: VCard? = null, val sent: VSent? = null, val dir: String = "fr_de", val i: Int = 0,
    /** Okul testi: gramer / okuma / yazma sorusu (study_items), bölüm ve puan */
    val item: String? = null, val data: JSONObject? = null, val sec: Int = -1, val points: Double = 0.0,
)
/** Bir sorunun ilk cevabı */
data class VAns(val q: VQ, val correct: Boolean, val given: String? = null, val score: Double? = null, /** bu soruya harcanan süre (sn) */ val sec: Int? = null) {
    /** 0–1 arası puan payı */
    val frac: Double get() = score ?: if (correct) 1.0 else 0.0
}

/** Görev testi: sunucunun ürettiği sorular */
data class VTest(
    val testRunId: String, val runId: String, val title: String, val name: String, val attempt: Int, val attempts: Int,
    val mode: String, val passPct: Int, val maxMinutes: Int, val items: List<VQ>, val questions: Int,
    /** practice | school_test | school_exam */
    val kind: String = "practice", val sections: List<VSection> = emptyList(), val timeLimitMin: Int = 0,
    val startedAt: Long = System.currentTimeMillis(), val passGrade: Int = 3,
    /** fr | math; matematikte cevap şekli: mc | write | mixed */
    val subject: String = "fr", val answerMode: String = "mc",
    /** yarım kalan testte daha önce verilen cevaplar (sunucu ya da telefonda saklanan, hangisi fazlaysa) */
    val progress: JSONArray = JSONArray(),
    /** testten çıkış hakkı: kullanılan / en fazla */
    val exitsUsed: Int = 0, val maxExits: Int = 3,
) {
    val exitsLeft: Int get() = (maxExits - exitsUsed).coerceAtLeast(0)
    val school: Boolean get() = kind != "practice"
    val deadline: Long? get() = if (timeLimitMin > 0) startedAt + timeLimitMin * 60_000L else null
}
data class VSection(val type: String, val title: String, val points: Double)

/** Çalışmada bir kartın sonucu: ilk cevabı biliyor muydu, kaç kez soruldu */
data class VResult(val cardId: String, val known: Boolean, val asked: Int)

fun sectionName(t: String) = when (t) {
    "words" -> "Kelime"; "translate" -> "Çeviri"; "conj" -> "Fiil çekimi"; "adjtable" -> "Sıfat tablosu"; "adjagree" -> "Sıfat uyumu"
    "order" -> "Cümle kur"; "reading" -> "Okuma"; "writing" -> "Yazma"; else -> t
}

private fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }

object Vocab {
    private const val TAG = "OrbitVocab"
    /** Görevden "Teste başla": açılacak görev çalışması (run id) */
    val openRun = MutableStateFlow<String?>(null)
    /** Görevden açılacak ders sayfası, ör. "path:bio" (öğrenme yolu) */
    val openPage = MutableStateFlow<String?>(null)
    private val _state = MutableStateFlow<VState?>(null)
    val state: StateFlow<VState?> = _state

    private fun cacheKey() = if (Lang.fr) "vocab" else "vocab_${Lang.code.value}"

    /** Dersi değiştir (fr | en): durum sıfırlanır, yeni dilin listesi yüklenir */
    fun switchLang(code: String) {
        if (Lang.code.value == code) return
        Lang.code.value = code
        _state.value = null
    }

    fun cached(): VState? {
        _state.value?.let { return it }
        val s = Store.prefs().getString(cacheKey(), null)?.let { runCatching { parse(JSONObject(it)) }.getOrNull() }
        _state.value = s
        return s
    }

    /** Sunucudan yükle (önce bekleyen çalışmaları gönder) */
    fun load(): String? = runCatching {
        flushPending()
        val raw = Api.rpc("device_vocab", JSONObject().put("p_subject", Lang.code.value))
        val s = parse(JSONObject(raw))
        Store.prefs().edit().putString(cacheKey(), raw).apply()
        _state.value = s
        null
    }.getOrElse { Log.w(TAG, "yüklenemedi", it); cached(); "İnternet yok, son kaydedilen liste gösteriliyor" }

    private fun parse(o: JSONObject): VState {
        val st = o.optJSONObject("settings") ?: JSONObject()
        val decks = o.optJSONArray("decks") ?: JSONArray()
        return VState(
            settings = VSettings(st.optString("direction", "fr_de"), st.optInt("daily_goal", 20), st.optBoolean("allow_closed", true)),
            today = runCatching { LocalDate.parse(o.optString("today")) }.getOrDefault(LocalDate.now()),
            doneToday = o.optInt("done_today"),
            decks = (0 until decks.length()).map { i ->
                val d = decks.getJSONObject(i)
                val cs = d.optJSONArray("cards") ?: JSONArray()
                val ss = d.optJSONArray("sentences") ?: JSONArray()
                VDeck(
                    d.getString("id"), d.optString("name"), d.optBoolean("mine"), d.optString("by"), d.optBoolean("study"),
                    (0 until cs.length()).map { j ->
                        val c = cs.getJSONObject(j)
                        VCard(
                            c.getString("id"), c.optString("fr"), c.optString("de"), c.optString("ex").takeIf { !c.isNull("ex") && it.isNotBlank() },
                            c.optBoolean("mine"), c.optInt("box"), if (c.isNull("due")) null else runCatching { LocalDate.parse(c.optString("due")) }.getOrNull(),
                            c.optInt("right"), c.optInt("wrong"), c.optBoolean("opt"),
                            if (c.isNull("last") || !c.has("last")) null else runCatching { java.time.OffsetDateTime.parse(c.optString("last")).toInstant() }.getOrNull(),
                        )
                    },
                    book = d.optString("book").takeIf { !d.isNull("book") && it.isNotBlank() },
                    unit = if (d.isNull("unit") || !d.has("unit")) null else d.optInt("unit"),
                    sentences = (0 until ss.length()).map { j -> ss.getJSONObject(j).let { VSent(it.getString("id"), it.optString("fr"), it.optString("de")) } },
                )
            },
            stats = o.optJSONObject("stats")?.let { VStats(it.optInt("seconds"), it.optInt("questions"), it.optInt("right"), it.optInt("wrong")) } ?: VStats(),
            recent = (o.optJSONArray("recent") ?: JSONArray()).let { a -> (0 until a.length()).map { k ->
                val r = a.getJSONObject(k)
                VRecent(r.optString("at"), r.optString("method"), r.optString("source"), r.optJSONArray("decks").strings(), r.optInt("cards"), r.optInt("known"), r.optJSONArray("wrong").strings())
            } },
        )
    }

    fun addDeck(name: String): String? = runCatching {
        Api.rpc("device_vocab_deck", JSONObject().put("p_name", name.trim()).put("p_subject", Lang.code.value)).trim('"')
    }.getOrNull()?.also { load() }

    /** "le chat - die Katze" satırları; ayraç: " - ", " = ", tab ya da ";" */
    fun parseLines(text: String): List<Pair<String, String>> = text.lines().mapNotNull { line ->
        val l = line.trim()
        if (l.isEmpty()) return@mapNotNull null
        val sep = listOf("\t", " = ", " - ", " – ", ";", "=").firstOrNull { l.contains(it) } ?: return@mapNotNull null
        val i = l.indexOf(sep)
        val a = l.substring(0, i).trim()
        val b = l.substring(i + sep.length).trim()
        if (a.isEmpty() || b.isEmpty()) null else a to b
    }

    fun addCards(deckId: String, cards: List<Triple<String, String, String?>>): Int? = runCatching {
        val arr = JSONArray()
        for ((fr, de, ex) in cards) arr.put(JSONObject().put("fr", fr).put("de", de).put("ex", ex ?: JSONObject.NULL))
        Api.rpc("device_vocab_add", JSONObject().put("p_deck", deckId).put("p_cards", arr)).trim().toIntOrNull()
    }.getOrNull()?.also { load() }

    fun editCard(id: String, fr: String, de: String, ex: String?, delete: Boolean): Boolean = runCatching {
        Api.rpc("device_vocab_card", JSONObject().put("p_card", id).put("p_fr", fr).put("p_de", de).put("p_ex", ex ?: JSONObject.NULL).put("p_delete", delete))
    }.isSuccess.also { if (it) load() }

    fun setStudy(deckId: String, on: Boolean): Boolean = runCatching {
        Api.rpc("device_vocab_study", JSONObject().put("p_deck", deckId).put("p_on", on))
    }.isSuccess.also { if (it) load() }

    fun setSettings(direction: String, goal: Int): Boolean = runCatching {
        Api.rpc("device_vocab_settings", JSONObject().put("p_direction", direction).put("p_goal", goal))
    }.isSuccess.also { if (it) load() }

    /** Çalışma bitti: sunucuya gönder; internet yoksa sakla, sonra gönderilir */
    fun finishSession(startedAt: Long, seconds: Int, results: List<VResult>, method: String = "flip", direction: String? = null): JSONObject? {
        if (results.isEmpty()) return null
        val body = JSONObject()
            .put("p_started", java.time.Instant.ofEpochMilli(startedAt).toString())
            .put("p_seconds", seconds)
            .put("p_method", method).put("p_direction", direction ?: JSONObject.NULL)
            .put("p_results", JSONArray().apply { results.forEach { put(JSONObject().put("card", it.cardId).put("known", it.known).put("n", it.asked)) } })
        return send("device_vocab_session", body)
    }

    /** Sunucuya gönder; internet yoksa sakla (sonra gönderilir) */
    private fun send(fn: String, body: JSONObject): JSONObject? {
        val r = runCatching { JSONObject(Api.rpc(fn, body)) }.getOrNull()
        if (r == null) {
            val arr = JSONArray(Store.prefs().getString("vocabPending", "[]"))
            arr.put(JSONObject(body.toString()).put("_fn", fn))
            Store.prefs().edit().putString("vocabPending", arr.toString()).apply()
        } else {
            app.orbit.service.Live.syncRequested = true
            runCatching { load() }
        }
        return r
    }

    private fun answersJson(answers: List<VAns>) = JSONArray().apply {
        for (a in answers) put(JSONObject().put("correct", a.correct).put("method", a.q.method).put("dir", a.q.dir)
            .put("given", a.given ?: JSONObject.NULL).put("i", a.q.i)
            .apply { a.q.card?.let { put("card", it.id) }; a.q.sent?.let { put("sentence", it.id) }; a.q.item?.let { put("item", it) }; a.score?.let { put("score", it) }; a.sec?.let { put("sec", it) } })
    }

    /** Kendi çalışması bitti (6 yöntemin hepsi): cevaplar, ilerleme, oturum */
    fun finishStudy(startedAt: Long, seconds: Int, method: String, dir: String, deckIds: List<String>, answers: List<VAns>, source: String = "self", subject: String? = null): JSONObject? {
        if (answers.isEmpty()) return null
        val body = JSONObject()
            .put("p_started", java.time.Instant.ofEpochMilli(startedAt).toString())
            .put("p_seconds", seconds).put("p_method", method).put("p_direction", dir)
            .put("p_deck_ids", JSONArray(deckIds)).put("p_answers", answersJson(answers)).put("p_source", source)
            .put("p_subject", subject ?: JSONObject.NULL)
        return send("device_study_session", body)
    }

    /** Görev testini başlat (ya da yarım kalanı sürdür) */
    fun startTest(runId: String): Result<VTest> = runCatching {
        val o = JSONObject(Api.rpc("device_test_start", JSONObject().put("p_run", runId)))
        var st = state.value ?: cached()
        val items = o.optJSONArray("items") ?: JSONArray()
        fun resolve(): List<VQ> = (0 until items.length()).mapNotNull { k ->
            val it = items.getJSONObject(k)
            val card = it.optString("card").takeIf { c -> c.isNotBlank() && !it.isNull("card") }?.let { c -> st?.card(c) }
            val sent = it.optString("sentence").takeIf { c -> c.isNotBlank() && !it.isNull("sentence") }?.let { c -> st?.sentence(c) }
            val item = it.optString("item").takeIf { c -> c.isNotBlank() && !it.isNull("item") }
            val sec = it.optInt("sec", -1); val pts = it.optDouble("points", 0.0).let { p -> if (p.isNaN()) 0.0 else p }
            when {
                item != null -> VQ(it.optString("method"), dir = "de_fr", i = it.optInt("i", k), item = item, data = it.optJSONObject("data") ?: JSONObject(), sec = sec, points = pts)
                card == null && sent == null -> null
                else -> VQ(it.optString("method"), card, sent, it.optString("dir", "fr_de"), it.optInt("i", k), sec = sec, points = pts)
            }
        }
        var qs = resolve()
        if (qs.size < items.length()) { load(); st = state.value; qs = resolve() }
        val trId = o.getString("test_run_id")
        // karışık cevap şekli: aynı deneme sürdürülürken ilk seçilen şekil korunur
        val amKey = "tam_$trId"
        val am = Store.prefs().getString(amKey, null) ?: o.optString("answer_mode", "mc").let { if (it == "mixed" || it.isBlank()) (if (Math.random() < 0.5) "mc" else "write") else it }
            .also { Store.prefs().edit().putString(amKey, it).apply() }
        val local = runCatching { JSONArray(Store.prefs().getString("tp_$trId", "[]")) }.getOrDefault(JSONArray())
        val remote = o.optJSONArray("progress") ?: JSONArray()
        qs = SubjectItems.prepareTest(qs, am)
        VTest(o.getString("test_run_id"), runId, o.optString("title"), o.optString("name"), o.optInt("attempt", 1), o.optInt("attempts", 1),
            o.optString("reward_mode", "per"), o.optInt("pass_pct", 80), o.optInt("max_minutes"), qs, o.optInt("questions", qs.size),
            kind = o.optString("kind", "practice").ifBlank { "practice" },
            sections = o.optJSONArray("sections")?.let { a -> (0 until a.length()).map { j -> a.getJSONObject(j).let { x ->
                VSection(x.optString("type"), x.optString("title").ifBlank { sectionName(x.optString("type")) }, x.optDouble("points", 0.0)) } } }.orEmpty(),
            timeLimitMin = o.optInt("time_limit_min", 0),
            startedAt = runCatching { java.time.OffsetDateTime.parse(o.optString("started_at")).toInstant().toEpochMilli() }.getOrDefault(System.currentTimeMillis()),
            passGrade = o.optInt("pass_grade", 3),
            subject = o.optString("subject", "fr").ifBlank { "fr" },
            answerMode = am, progress = if (local.length() > remote.length()) local else remote,
            exitsUsed = o.optInt("exits", 0), maxExits = o.optInt("max_exits", 3))
    }

    /** Görev testi bitti: sunucu puanı ve kazanılan süreyi hesaplar, görevi kapatır */
    fun finishTest(t: VTest, seconds: Int, answers: List<VAns>): JSONObject? {
        Store.prefs().edit().remove("tp_${t.testRunId}").remove("tam_${t.testRunId}").remove("tsec_${t.testRunId}").apply()
        return send("device_test_finish", JSONObject().put("p_test_run", t.testRunId).put("p_seconds", seconds).put("p_answers", answersJson(answers)))
    }

    /** Test ekranından çıkıldı ya da uygulama arka plana geçti: panelde "duraklatıldı" görünür (sonraki cevapla kalkar) */
    /** "Çık": çıkış hakkı düşer. Sonuç: (çıkabildi mi, kullanılan). İnternet yoksa çıkışa izin verilir. */
    fun exitTest(t: VTest): Pair<Boolean, Int> = runCatching {
        val o = JSONObject(Api.rpc("device_test_exit", JSONObject().put("p_test_run", t.testRunId)))
        o.optBoolean("ok") to o.optInt("used", t.exitsUsed + 1)
    }.getOrElse { true to t.exitsUsed + 1 }

    fun pauseTest(t: VTest) {
        runCatching { Api.rpc("device_test_pause", JSONObject().put("p_test_run", t.testRunId)) }
    }

    /** Testte her cevaptan sonra: telefona ve sunucuya ara kayıt (uygulama kapanır / güncellenirse kaldığı yerden devam) */
    fun saveProgress(t: VTest, answers: List<VAns>) {
        val arr = answersJson(answers.sortedBy { it.q.i })
        Store.prefs().edit().putString("tp_${t.testRunId}", arr.toString()).apply()
        runCatching { Api.rpc("device_test_progress", JSONObject().put("p_test_run", t.testRunId).put("p_answers", arr)) }
    }

    /** Test seçenekleri: doğru kart + aynı desteden (yetmezse diğerlerinden) 3 farklı kart */
    fun optionCards(s: VState, c: VCard, answerFr: Boolean): List<VCard> {
        fun side(x: VCard) = norm(if (answerFr) x.fr else x.de)
        val deck = s.decks.firstOrNull { d -> d.cards.any { it.id == c.id } }
        val pool = (deck?.cards.orEmpty().shuffled() + s.decks.flatMap { it.cards }.shuffled())
            .filter { it.id != c.id && side(it) != side(c) }
            .distinctBy { side(it) }
        return (pool.take(3) + c).shuffled()
    }

    /** Cümle cevabı: noktalama / büyük harf önemsiz; aksan eksikse ya da 1–2 harf hatası varsa doğru sayılır (notla) */
    fun checkSentence(answer: String, expected: String): Check {
        fun clean(x: String) = x.lowercase().replace("’", "'").replace(Regex("\\([^)]*\\)|\\[[^\\]]*\\]"), " ").replace(Regex("[^\\p{L}\\p{N}' ]"), " ").replace(Regex("\\s+"), " ").trim()
        val a = clean(answer); val e = clean(expected)
        if (a.isEmpty()) return Check(Grade.WRONG, null)
        if (a == e) return Check(Grade.OK, null)
        val a2 = noAccent(a); val e2 = noAccent(e)
        if (a2 == e2) return Check(Grade.NEAR, "Doğru sayıldı, aksanlara dikkat")
        if (lev(a2, e2) <= maxOf(1, e2.length / 20)) return Check(Grade.NEAR, "Küçük bir yazım hatası var, doğru sayıldı")
        return Check(Grade.WRONG, null)
    }

    /** Cümle kur: kelime parçaları */
    fun tokens(fr: String): List<String> = fr.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    fun sameSentence(a: String, b: String): Boolean {
        fun clean(x: String) = x.lowercase().replace("’", "'").replace(Regex("[^\\p{L}\\p{N}']"), "")
        return clean(a) == clean(b)
    }

    private fun flushPending() {
        val arr = JSONArray(Store.prefs().getString("vocabPending", "[]"))
        if (arr.length() == 0) return
        val left = JSONArray()
        for (i in 0 until arr.length()) {
            val b = arr.getJSONObject(i)
            val fn = b.optString("_fn", "device_vocab_session").ifBlank { "device_vocab_session" }
            val body = JSONObject(b.toString()).apply { remove("_fn") }
            val ok = runCatching { Api.rpc(fn, body) }.isSuccess
            if (!ok) left.put(arr.getJSONObject(i))
        }
        Store.prefs().edit().putString("vocabPending", left.toString()).apply()
        if (left.length() < arr.length()) app.orbit.service.Live.syncRequested = true
    }

    /**
     * Bugünkü çalışma: çalışma alanındaki destelerden zamanı gelen tekrarlar önce, sonra yeni kartlar; toplam günlük hedef kadar.
     * deckId verilirse sadece o deste (hepsi, sırası karışık).
     */
    /** Son seçilen çalışma şekli / yön / kart sayısı (bir sonraki açılışta aynısı seçili gelir) */
    fun lastPick(): Triple<String, String, Int> {
        val p = Store.prefs()
        return Triple(p.getString("vocabMethod", "flip") ?: "flip", p.getString("vocabDir", null) ?: (state.value?.settings?.direction ?: "fr_de"), p.getInt("vocabCount", 20))
    }
    /** Çocuğun kaydettiği kendi testleri (telefonda saklanır) */
    fun myTests(): List<JSONObject> = runCatching {
        val a = JSONArray(Store.prefs().getString("vocabMyTests", "[]")); (0 until a.length()).map { a.getJSONObject(it) }
    }.getOrDefault(emptyList())
    fun saveMyTests(list: List<JSONObject>) { Store.prefs().edit().putString("vocabMyTests", JSONArray(list).toString()).apply() }

    fun savePick(method: String, dir: String, count: Int) {
        Store.prefs().edit().putString("vocabMethod", method).putString("vocabDir", dir).putInt("vocabCount", count).apply()
    }

    /** Otomatik test: önce zor bilinenler ve yeniler (kutu küçük, yanlış çok), sonra diğerleri */
    fun quizPick(cards: List<VCard>, n: Int): List<VCard> =
        cards.distinctBy { it.id }.sortedWith(compareBy<VCard>({ it.box }, { -it.wrong }).thenBy { Math.random() }).take(n).shuffled()

    /** 4 seçenek: doğru cevap + aynı desteden (yetmezse diğer destelerden) 3 farklı yanlış */
    fun options(s: VState, c: VCard, answerFr: Boolean): List<String> {
        val right = if (answerFr) c.fr else c.de
        val deck = s.decks.firstOrNull { d -> d.cards.any { it.id == c.id } }
        val pool = (deck?.cards.orEmpty().shuffled() + s.decks.flatMap { it.cards }.shuffled())
            .map { if (answerFr) it.fr else it.de }
            .filter { norm(it) != norm(right) }
            .distinctBy { norm(it) }
        return (pool.take(3) + right).shuffled()
    }

    enum class Grade { OK, NEAR, CLOSE, WRONG }
    data class Check(val grade: Grade, val note: String?)

    private val ARTICLES = listOf("l'", "l’", "le ", "la ", "les ", "un ", "une ", "des ", "der ", "die ", "das ", "ein ", "eine ", "den ", "dem ")
    /** Karşılaştırma için: küçük harf, kesme işareti tek tip, parantez içi notlar ve noktalama (.,!?;:«»… - vb.) yok sayılır */
    fun norm(x: String) = x.lowercase().replace('’', '\'').replace('`', '\'').replace('´', '\'')
        .replace(Regex("\\([^)]*\\)|\\[[^\\]]*\\]"), " ")
        .replace(Regex("[.,!?;:¿¡«»\"“”„…–—\\-]"), " ")
        .replace(Regex("\\s+"), " ").trim()
    fun noAccent(x: String) = java.text.Normalizer.normalize(x.replace("œ", "oe").replace("æ", "ae").replace("ß", "ss"), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{Mn}+"), "").replace("’", "'")
    private fun noArticle(x: String): String { val l = x.replace("’", "'"); for (a in ARTICLES) if (l.startsWith(a.replace("’", "'"))) return l.removePrefix(a.replace("’", "'")).trim(); return l }
    private fun lev(a: String, b: String): Int {
        val d = IntArray(b.length + 1) { it }
        for (i in 1..a.length) { var prev = d[0]; d[0] = i
            for (j in 1..b.length) { val t = d[j]; d[j] = minOf(d[j] + 1, d[j - 1] + 1, prev + if (a[i - 1] == b[j - 1]) 0 else 1); prev = t } }
        return d[b.length]
    }

    /** Kelime türü / açıklama işaretleri yazılmak zorunda değil: (Adv.), (m.), (fam.), qc, qn, jdn., etw. … */
    private val SKIP = setOf("qc", "qn", "jdn.", "jdm.", "jds.", "etw.", "…", "...", "+")
    fun bare(x: String): String = x.replace(Regex("\\([^)]*\\)"), " ").split(Regex("\\s+")).filter { it.isNotBlank() && it.lowercase() !in SKIP }.joinToString(" ")

    /** Yazılan cevabı değerlendir: büyük/küçük harf ve boşluk önemsiz; aksan ya da artikel eksikse "neredeyse" (doğru sayılır) */
    fun check(answer: String, expected: String): Check {
        // Çocuk birden fazla karşılık yazdıysa ("Grüß dich / Hallo"): parçalardan biri doğruysa doğru
        val parts0 = answer.split('/', ';').map { it.trim() }.filter { it.isNotEmpty() }
        if (parts0.size > 1) {
            val rs = parts0.map { check(it, expected) }
            rs.firstOrNull { it.grade == Grade.OK }?.let { return it }
            rs.firstOrNull { it.grade == Grade.NEAR }?.let { return it }
        }
        val a = norm(bare(answer)).ifEmpty { norm(answer) }
        if (a.isEmpty()) return Check(Grade.WRONG, null)
        val parts = listOf(expected) + expected.split('/', ';', ',')
        // "(denn)" gibi isteğe bağlı kısımlar: yazılsa da yazılmasa da doğru
        val alts = (parts.map { norm(it) } + parts.map { norm(bare(it)) } + parts.map { norm(it.replace("(", " ").replace(")", " ")) }).filter { it.isNotEmpty() }.distinct()
        if (alts.any { it == a }) return Check(Grade.OK, null)
        alts.firstOrNull { noAccent(it) == noAccent(a) }?.let { return Check(Grade.NEAR, "Doğru sayıldı, aksanla: $it") }
        alts.firstOrNull { noArticle(it) == noArticle(a) || noAccent(noArticle(it)) == noAccent(noArticle(a)) }?.let { return Check(Grade.NEAR, "Doğru sayıldı, artikelle: $it") }
        if (alts.any { val x = noAccent(noArticle(it)); val y = noAccent(noArticle(a)); x.length >= 4 && lev(x, y) == 1 }) return Check(Grade.CLOSE, "Çok yaklaştın!")
        return Check(Grade.WRONG, null)
    }

    fun buildSession(s: VState, deckId: String? = null): List<VCard> {
        if (deckId != null) return s.decks.firstOrNull { it.id == deckId }?.cards.orEmpty().shuffled()
        val cards = s.decks.filter { it.study }.flatMap { it.cards }.distinctBy { it.id }
        val due = cards.filter { it.dueOn(s.today) }.sortedBy { it.due }
        val goal = (s.settings.dailyGoal - s.doneToday).coerceAtLeast(10)
        val fresh = cards.filter { it.isNew }
        return (due + fresh).take(maxOf(goal, due.size.coerceAtMost(100))).shuffled()
    }
}
