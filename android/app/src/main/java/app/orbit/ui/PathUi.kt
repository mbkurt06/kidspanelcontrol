package app.orbit.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.MDeck
import app.orbit.data.MItem
import app.orbit.data.MathItems
import app.orbit.data.SubjectItems
import app.orbit.data.VAns
import app.orbit.data.VQ
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/*
 * 🚀 Öğrenme yolu (bütün dersler): her konu yolda bir durak, 3 yıldız.
 *  ⭐ 1 Tanı   : bilgi kartları (lern / adim) + kart, eşleştir, seçmeli, doğru/yanlış
 *  ⭐ 2 Uygula : boşluk, sıralama, gruplama, resimde işaretle, seçmeli
 *  ⭐ 3 Yaz    : terimi yaz, hesapla, açıklama (matematikte yazarak)
 * Bir ders %80 ve üstü bitince o seviyenin yıldızı kazanılır (sunucu vocab_sessions'tan sayar).
 * Yanlış yapılan soru dersin sonunda tekrar gelir. Sonraki durak bir önceki 1 yıldız olunca açılır;
 * kilitli durakta "atlama testi" (seviye 2) ile ileri geçilebilir.
 */

val LEARN_METHODS = setOf("lern", "adim")
/** Öğrenme yolunda puanlanmayan adımlar: bilgi kartı, adım adım örnek, kitaptaki örnekten çözümlü örnek */
val TEACH_METHODS = LEARN_METHODS + "ex"

private fun JSONArray?.list(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }

/** Önce yanlışlar, sonra yeniler, en son bilinenler */
private fun prio(items: List<MItem>, keepOrder: Boolean): List<MItem> {
    val base = if (keepOrder) items else items.shuffled()
    return base.sortedBy { when (it.last) { false -> 0; null -> 1; true -> 2 } }
}

object PathLesson {
    const val PASS = 80

    private fun rnd() = if (Math.random() < 0.5) "t2d" else "d2t"

    private fun subjPractice(items: List<MItem>, level: Int, n: Int): List<(Int) -> VQ> {
        val bs = items.filter { it.type == "begriff" }
        val pool = bs.map { it.data }
        val out = ArrayList<(Int) -> VQ>()
        fun q(it: MItem, m: String, dir: String = "d2t", data: JSONObject = it.data): (Int) -> VQ = { k -> VQ(m, dir = dir, i = k, item = it.id, data = data) }
        fun luecke(it: MItem) = it.data.optString("term").length >= 3 && it.data.optString("ex").contains(it.data.optString("term"), true)
        fun rf(b: MItem): (Int) -> VQ = { k ->
            val other = pool.filter { it.optString("term") != b.data.optString("term") }.randomOrNull()
            val ok = other == null || Math.random() < 0.5
            VQ("b_rf", dir = "d2t", i = k, item = b.id, data = JSONObject(b.data.toString()).put("_def", if (ok) b.data.optString("def") else other!!.optString("def")).put("_ok", ok).put("_of", if (ok) "" else other!!.optString("term")))
        }
        val keep = level == 1
        when (level) {
            1 -> for (it in prio(items, keep)) when (it.type) {
                "begriff" -> out.add(when ((0..3).random()) {
                    0 -> q(it, "b_flip", rnd())
                    1 -> if (pool.size >= 4) { val d = rnd(); q(it, "b_wahl", d, SubjectItems.withOptions(it.data, pool, d)) } else q(it, "b_flip", rnd())
                    2 -> if (pool.size >= 2) rf(it) else q(it, "b_flip", rnd())
                    else -> q(it, "b_flip", rnd())
                })
                "wahl", "rf" -> out.add(q(it, it.type))
            }
            2 -> for (it in prio(items, keep)) when (it.type) {
                "luecke", "reihe", "gruppe", "beschrift", "wahl" -> out.add(q(it, it.type))
                "begriff" -> out.add(when {
                    luecke(it) && Math.random() < 0.6 -> q(it, "b_luecke")
                    pool.size >= 4 -> q(it, "b_wahl", "t2d", SubjectItems.withOptions(it.data, pool, "t2d"))
                    else -> q(it, "b_write")
                })
                "rf" -> if (Math.random() < 0.4) out.add(q(it, "rf"))
            }
            else -> for (it in prio(items, keep)) when (it.type) {
                "begriff" -> out.add(q(it, "b_write"))
                "rechnen", "luecke", "reihe" -> out.add(q(it, it.type))
                "frei" -> if (out.none { f -> f(0).method == "frei" }) out.add(q(it, "frei"))
            }
        }
        return out.take(n)
    }

    private fun mathPractice(items: List<MItem>, level: Int, n: Int): List<(Int) -> VQ> {
        val usable = items.filter { it.type != "open" && it.type !in LEARN_METHODS }
        val pick = when (level) {
            // tanı: kitaptaki sırayla, önce ilk (kolay) sorular
            1 -> prio(usable.take(maxOf(n, usable.size / 2)), true)
            2 -> prio(usable, false)
            else -> prio(usable.filter { it.type == "num" || it.type == "term" || it.type == "error" }.ifEmpty { usable }, false)
        }
        return pick.take(n).map { it -> { k: Int -> MathItems.q(it, k) } }
    }

    private fun refKey(d: JSONObject): String {
        val r = d.optJSONObject("ref") ?: return ""
        return r.optString("page") + ":" + (if (r.isNull("nr")) "" else r.optString("nr"))
    }
    private fun isExample(it: MItem) = it.data.optString("tag") == "beispiel"

    /**
     * Matematik ⭐ Tanı: kural → çözümlü örnek (adım adım) → sen dene (benzer 2 soru) → sonraki kural …
     * Kural kartı (lern): ex = kitaptaki örneklerin ifadeleri, try = "sayfa:nr" alıştırmaları.
     * Kural kartı yoksa: kitaptaki her örnek, aynı sayfadaki/sonraki sayfadaki alıştırmalarla verilir.
     */
    private fun mathTeach(deck: MDeck): List<(Int) -> VQ> {
        val items = deck.items
        val rules = items.filter { it.type in LEARN_METHODS }
        val examples = items.filter { isExample(it) }
        val practice = items.filter { it.type !in LEARN_METHODS && it.type != "open" && !isExample(it) }
        val used = HashSet<String>()
        val seq = ArrayList<(Int) -> VQ>()
        fun teach(it: MItem) { seq.add { k -> VQ(if (it.type in LEARN_METHODS) it.type else "ex", dir = "learn", i = k, item = it.id, data = it.data) } }
        fun tryOn(cands: List<MItem>, n: Int) {
            for (it in prio(cands.filter { it.id !in used }, true).take(n)) { used.add(it.id); seq.add { k -> MathItems.q(it, k) } }
        }
        if (rules.isNotEmpty()) {
            for (r in rules) {
                teach(r)
                val ex = r.data.optJSONArray("ex").list()
                // ilk örnek adım adım gösterilir; ikinci örneği çocuk kendisi çözer (örnekteki gibi)
                val exs = examples.filter { it.data.optString("expr") in ex && it.id !in used }.distinctBy { it.data.optString("expr") }.take(2)
                exs.forEachIndexed { j, e ->
                    used.add(e.id)
                    if (j == 0) teach(e) else seq.add { k -> MathItems.q(e, k).copy(dir = "guided") }
                }
                val tr = r.data.optJSONArray("try").list()
                if (tr.isNotEmpty()) tryOn(practice.filter { refKey(it.data) in tr }, r.data.optInt("n", 2))
            }
        } else {
            for ((j, e) in examples.distinctBy { it.data.optString("expr") }.withIndex()) {
                used.add(e.id)
                if (j % 2 == 0) teach(e) else { seq.add { k -> MathItems.q(e, k).copy(dir = "guided") }; continue }
                val p = e.data.optJSONObject("ref")?.optInt("page") ?: -1
                tryOn(practice.filter { val q = it.data.optJSONObject("ref")?.optInt("page") ?: -2; q == p || q == p + 1 }, 2)
            }
        }
        // kural/örnek hiç yoksa: kitaptaki sırayla ilk sorular
        if (seq.none { true }) tryOn(practice, 8)
        return seq
    }

    /** Sorunun konusunu anlatan bilgi kartı (anahtar kelime eşleşmesi) */
    private fun hintFor(learn: List<MItem>, m: MItem?): JSONObject? {
        if (m == null || learn.isEmpty()) return null
        val d = m.data
        val t = d.optString("term").lowercase()
        val kws = if (t.isNotBlank()) listOf(t) else Regex("[A-Za-zÄÖÜäöüß]{6,}").findAll(listOf("q", "s", "text").joinToString(" ") { d.optString(it) } + " " + d.optJSONArray("items")?.toString().orEmpty() + " " + d.optJSONArray("options")?.toString().orEmpty()).map { it.value.lowercase() }.distinct().toList()
        val c = learn.firstOrNull { l -> val tx = (l.data.optString("title") + " " + l.data.optString("text")).lowercase(); kws.any { tx.contains(it) } } ?: return null
        return JSONObject().put("title", c.data.optString("title")).put("text", c.data.optString("text"))
    }

    /** Bir konunun dersi. Bilgi kartları birinci seviyede, ikişer üçer, aralarına sorular serpiştirilir. */
    fun build(code: String, deck: MDeck, level: Int): List<VQ> = buildRaw(code, deck, level).map { v ->
        // 💡 ile ilgili kartı yeniden gösterebilmek için (bilgi kartlarının kendisi hariç)
        if (v.method in TEACH_METHODS || code == "math" || v.data == null) v
        else hintFor(deck.items.filter { it.type == "lern" }, deck.items.firstOrNull { it.id == v.item })?.let { h -> v.copy(data = JSONObject(v.data.toString()).put("_hint", h)) } ?: v
    }

    private fun buildRaw(code: String, deck: MDeck, level: Int): List<VQ> {
        if (code == "math" && level == 1) return mathTeach(deck).mapIndexed { k, f -> f(k) }
        val learn = deck.items.filter { it.type in LEARN_METHODS }
        val rest = deck.items.filter { it.type !in LEARN_METHODS }
        val n = if (level == 1) 10 else 12
        val practice = if (code == "math") mathPractice(rest, level, n) else subjPractice(rest, level, n)
        val seq = ArrayList<(Int) -> VQ>()
        if (level == 1 && learn.isNotEmpty() && code != "math") {
            // her soru, onu anlatan bilgi kartından sonra gelir (terim / anahtar kelime kartta geçiyorsa)
            val texts = learn.map { (it.data.optString("title") + " " + it.data.optString("text") + " " + it.data.optJSONArray("terms").list().joinToString(" ")).lowercase() }
            fun keyWords(m: MItem): List<String> {
                val d = m.data
                val t = d.optString("term").lowercase()
                if (t.isNotBlank()) return listOf(t)
                val raw = listOf("q", "s", "text").joinToString(" ") { d.optString(it) } + " " + d.optJSONArray("items")?.toString().orEmpty() + " " + d.optJSONArray("marks")?.toString().orEmpty()
                return Regex("[A-Za-zÄÖÜäöüß]{6,}").findAll(raw).map { it.value.lowercase() }.distinct().toList()
            }
            val buckets = Array(learn.size) { ArrayList<(Int) -> VQ>() }
            val tail = ArrayList<(Int) -> VQ>()
            val pItems = practice.map { f -> f to rest.firstOrNull { it.id == f(0).item } }
            for ((f, m) in pItems) {
                val kw = m?.let { keyWords(it) }.orEmpty()
                val idx = if (kw.isEmpty()) -1 else texts.indexOfFirst { tx -> kw.any { w -> tx.contains(w) } }
                if (idx >= 0) buckets[idx].add(f) else tail.add(f)
            }
            for (i in learn.indices) {
                val it = learn[i]
                seq.add { k -> VQ(it.type, dir = "learn", i = k, item = it.id, data = it.data) }
                seq.addAll(buckets[i].take(3))
                tail.addAll(buckets[i].drop(3))
            }
            seq.addAll(tail)
        } else if (level == 1 && learn.isNotEmpty()) {
            val chunks = learn.chunked(2)
            val per = maxOf(1, practice.size / chunks.size)
            var p = 0
            for ((ci, c) in chunks.withIndex()) {
                for (it in c) seq.add { k -> VQ(it.type, dir = "learn", i = k, item = it.id, data = it.data) }
                val take = if (ci == chunks.lastIndex) practice.size - p else minOf(per, practice.size - p)
                repeat(take) { seq.add(practice[p++]) }
            }
        } else seq.addAll(practice)
        // eşleştirme: birinci seviyede 3–5 terim varsa sona bir grup
        if (level == 1 && code != "math") {
            val bs = prio(rest.filter { it.type == "begriff" }, false).take(5)
            if (bs.size >= 3) for (b in bs) seq.add { k -> VQ("b_match", dir = "d2t", i = k, item = b.id, data = b.data) }
        }
        return seq.mapIndexed { k, f -> f(k) }
    }

    /** Ünite tekrarı: ünitedeki bütün konulardan karışık (uygula seviyesi) */
    fun review(code: String, decks: List<MDeck>, onlyWrong: Boolean = false): List<VQ> {
        val items = decks.flatMap { it.items }.filter { it.type !in LEARN_METHODS }.let { l -> if (onlyWrong) l.filter { it.last == false } else l }
        val prac = if (code == "math") mathPractice(items, 2, 15) else subjPractice(items, 2, 15).ifEmpty { subjPractice(items, 1, 15) }
        return prac.mapIndexed { k, f -> f(k) }
    }
}

object PathNav { var unlockAll = false }

private fun levelName(l: Int) = when (l) { 1 -> "Tanı"; 2 -> "Uygula"; else -> "Yaz" }
private fun stars(n: Int) = "★".repeat(n.coerceIn(0, 3)) + "☆".repeat(3 - n.coerceIn(0, 3))

/** Öğrenme yolu ekranı (Biyoloji, Matematik ve diğer okul dersleri) */
@Composable
fun PathScreen(code: String, title: String, onBack: () -> Unit, onStart: (VRun) -> Unit) {
    val subjAll by SubjectItems.state.collectAsState()
    val mathAll by MathItems.state.collectAsState()
    var note by remember(code) { mutableStateOf<String?>(null) }
    LaunchedEffect(code) {
        if (code == "math") { MathItems.cached(); note = withContext(Dispatchers.IO) { MathItems.load() } }
        else { SubjectItems.cached(code); note = withContext(Dispatchers.IO) { SubjectItems.load(code) } }
    }
    val ds = (if (code == "math") mathAll else subjAll[code])?.filter { d -> d.items.any { it.type !in LEARN_METHODS } }
    var pick by remember(code) { mutableStateOf<MDeck?>(null) }
    var jump by remember(code) { mutableStateOf<MDeck?>(null) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Geri") }
        Text("🚀 $title · Öğrenme yolu", color = C.text, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
    }
    if (ds == null) { Muted(note ?: "Yükleniyor…"); return }
    if (ds.isEmpty()) { Card { Muted("Bu derste henüz konu yok.") }; return }
    fun start(qs: List<VQ>, name: String, level: Int, deckIds: List<String>, regen: () -> List<VQ>) {
        if (qs.isEmpty()) return
        onStart(VRun(qs, if (level in 1..3) "path$level" else "pathU", "learn", deckIds, name, regen = regen, source = "path",
            mode = if (code == "math" && level == 3) "write" else "mc", subject = code))
    }
    fun lesson(d: MDeck, level: Int) = start(PathLesson.build(code, d, level), "${d.name} · ${stars(level).replace("☆", "")} ${levelName(level)}", level, listOf(d.id)) { PathLesson.build(code, d, level) }

    // özet
    val total = ds.sumOf { it.stars }; val max = ds.size * 3
    Card {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(C.surface2).padding(10.dp), contentAlignment = Alignment.Center) {
                Text("⭐ $total / $max", color = C.warn, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
            Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(C.surface2).padding(10.dp), contentAlignment = Alignment.Center) {
                Text("✓ ${ds.count { it.stars >= 1 }} / ${ds.size} konu", color = C.good, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        val wrong = ds.flatMap { it.items }.count { it.last == false && it.type !in LEARN_METHODS }
        if (wrong > 0) BigButton("🔁 Günlük tekrar · yanlışlarım ($wrong)", C.warn) {
            start(PathLesson.review(code, ds, onlyWrong = true), "🔁 Tekrar", 0, ds.map { it.id }) { PathLesson.review(code, ds, onlyWrong = true) }
        }
    }
    // açık duraklar: sırayla, bir önceki 1 yıldız olunca
    val firstOpen = ds.indexOfFirst { it.stars == 0 }.let { if (it < 0) ds.size else it }
    fun unlocked(i: Int) = PathNav.unlockAll || i <= firstOpen || ds[i].stars > 0
    var idx = 0
    for ((unit, list) in ds.groupBy { it.unit }) {
        Text((if (unit > 0) (if (code == "math") "Kapitel $unit" else "Kapitel $unit") + " · " else "") + (list.first().book ?: ""),
            color = C.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
        for ((j, d) in list.withIndex()) {
            val i = idx++
            val open = unlocked(i)
            val current = i == firstOpen
            val offset = listOf(0, 50, 80, 50, 0, -50, -80, -50)[j % 8]
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.Center) {
                Column(Modifier.padding(start = if (offset > 0) (offset * 2).dp else 0.dp, end = if (offset < 0) (-offset * 2).dp else 0.dp)
                    .width(150.dp).clickable { if (open) pick = d else jump = d }, horizontalAlignment = Alignment.CenterHorizontally) {
                    val bg = when { d.stars >= 3 -> Color(0xFFF2B84B); d.stars > 0 -> C.good; current -> C.accent; open -> C.surface2; else -> C.surface2 }
                    Box(Modifier.size(if (current) 72.dp else 62.dp).clip(CircleShape).background(bg)
                        .border(if (current) 4.dp else 2.dp, if (current) C.accent.copy(alpha = 0.45f) else C.line, CircleShape), contentAlignment = Alignment.Center) {
                        Text(when { !open -> "🔒"; d.stars >= 3 -> "👑"; d.stars > 0 -> "✓"; else -> "▶" }, fontSize = 24.sp, color = Color.White)
                    }
                    Text(stars(d.stars), color = if (d.stars > 0) C.warn else C.muted, fontSize = 13.sp)
                    Text(d.name, color = if (open) C.text else C.muted, fontSize = 12.sp, textAlign = TextAlign.Center, maxLines = 2)
                }
            }
        }
        // ünite tekrarı
        val all1 = list.all { it.stars >= 1 } || PathNav.unlockAll
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.Center) {
            Column(Modifier.width(170.dp).clip(RoundedCornerShape(14.dp)).background(if (all1) C.surface2 else C.surface).border(1.dp, C.line, RoundedCornerShape(14.dp))
                .clickable(enabled = all1) { start(PathLesson.review(code, list), "🏆 Kapitel $unit tekrarı", 0, list.map { it.id }) { PathLesson.review(code, list) } }
                .padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (all1) "🏆" else "🔒", fontSize = 24.sp)
                Text("Ünite tekrarı", color = if (all1) C.text else C.muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                if (!all1) Muted("Bütün konular ⭐ olunca açılır", 11)
            }
        }
    }
    note?.let { Muted(it, 12) }
    Muted("Her ders 5–8 dakika. %${PathLesson.PASS} ve üstü bitirirsen yıldız kazanırsın. Yanlışların dersin sonunda tekrar gelir.", 12)

    pick?.let { d ->
        AlertDialog(onDismissRequest = { pick = null },
            title = { Text(d.name) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Muted("${d.items.count { it.type in LEARN_METHODS }} bilgi kartı · ${d.items.count { it.type !in LEARN_METHODS }} soru · ${d.lessons} ders yapıldı", 13)
                    for (l in 1..3) {
                        val can = l <= d.stars + 1
                        val got = d.stars >= l
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (can) C.surface2 else C.surface)
                            .border(if (l == d.stars + 1) 2.dp else 1.dp, if (l == d.stars + 1) C.accent else C.line, RoundedCornerShape(12.dp))
                            .clickable(enabled = can) { pick = null; lesson(d, l) }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("★".repeat(l), color = if (got) C.warn else C.muted, fontSize = 16.sp, modifier = Modifier.width(52.dp))
                            Column(Modifier.weight(1f)) {
                                Text(levelName(l), color = if (can) C.text else C.muted, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Muted(when (l) { 1 -> "Öğren: bilgi kartları, kart çevir, seç"; 2 -> "Boşluk, sırala, grupla, resimde işaretle"; else -> "Kendin yaz" + if (code == "math") " (yazarak çöz)" else "" }, 11)
                            }
                            Text(if (got) "✓" else if (can) "▶" else "🔒", color = if (got) C.good else C.accent, fontSize = 16.sp)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { pick = null }) { Text("Kapat") } })
    }
    jump?.let { d ->
        AlertDialog(onDismissRequest = { jump = null },
            title = { Text("🔒 ${d.name}") },
            text = { Text("Bu durak önceki konular bitince açılır. Konuyu zaten biliyorsan atlama testini yap: %${PathLesson.PASS} ve üstü bitirirsen ⭐⭐ kazanırsın ve yol buradan devam eder.") },
            confirmButton = { TextButton(onClick = { jump = null; lesson(d, 2) }) { Text("⏭ Atlama testi") } },
            dismissButton = { TextButton(onClick = { jump = null }) { Text("Vazgeç") } })
    }
}

// ---------------- Bilgi kartı ve adım adım örnek ----------------

/** 📖 Bilgi kartı: {title, text, img?, terms?[], tip?, math?[]} — puanlanmaz, "Anladım" ile geçilir */
@Composable
fun LearnCardQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    if (q.method == "adim") { StepsQ(q, onResult); return }
    if (q.method == "ex") { ExampleQ(q, onResult); return }
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(C.surface2).border(2.dp, C.accent.copy(alpha = 0.5f), RoundedCornerShape(20.dp)).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("📖 Öğren", 12)
            d.optString("title").takeIf { it.isNotBlank() }?.let { Text(it, color = C.text, fontSize = 21.sp, fontWeight = FontWeight.Bold) }
            Figure(d)
            for (p in d.optString("text").split("\n").filter { it.isNotBlank() })
                Text(if (p.startsWith("- ")) "•  " + p.drop(2) else p, color = C.text, fontSize = 16.sp, lineHeight = 23.sp)
            for (m in d.optJSONArray("math").list()) MathText(m, 19.sp, center = true)
            val terms = d.optJSONArray("terms").list()
            if (terms.isNotEmpty()) {
                Muted("Önemli kavramlar", 11)
                for (t in terms) Text("🔑 $t", color = C.accent, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            }
            d.optString("tip").takeIf { it.isNotBlank() }?.let {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(C.warn.copy(alpha = 0.18f)).padding(10.dp)) { Text("💡 $it", color = C.text, fontSize = 14.sp) }
            }
        }
    }, actions = {
        // hemen geçilmesin: kartı okumak için kısa bir süre
        var ready by remember(q.i) { mutableStateOf(false) }
        LaunchedEffect(q.i) { kotlinx.coroutines.delay(2500); ready = true }
        BigButton(if (ready) "Anladım ›" else "Oku…", C.accent, enabled = ready) { onResult(VAns(q, true)) }
    })
}

/** 🪜 Adım adım örnek: {q, img?, steps:[{t, m?}], answer?} — adımlar tek tek açılır */
@Composable
private fun StepsQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val steps = d.optJSONArray("steps") ?: JSONArray()
    var shown by remember(q.i) { mutableIntStateOf(0) }
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(C.surface2).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("🪜 Örnek · adım adım", 12)
            Text(d.optString("q"), color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Figure(d)
            for (k in 0 until minOf(shown, steps.length())) {
                val s = steps.opt(k)
                val t = if (s is JSONObject) s.optString("t") else s.toString()
                val m = if (s is JSONObject) s.optString("m") else ""
                Row(verticalAlignment = Alignment.Top) {
                    Text("${k + 1}.", color = C.accent, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(26.dp))
                    Column(Modifier.weight(1f)) {
                        if (t.isNotBlank()) Text(t, color = C.text, fontSize = 15.sp)
                        if (m.isNotBlank()) MathText(m, 18.sp)
                    }
                }
            }
            if (shown >= steps.length()) d.optString("answer").takeIf { it.isNotBlank() }?.let {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(C.good.copy(alpha = 0.18f)).padding(10.dp)) {
                    if (it.any { c -> c.isDigit() } && it.length < 40) MathText("= $it", 19.sp, bold = true) else Text("✓ $it", color = C.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        Spacer(Modifier.heightIn(min = 4.dp).height(4.dp))
    }, actions = {
        if (shown < steps.length()) BigButton("Sonraki adım ›  (${shown + 1}/${steps.length()})", C.surface2) { shown++ }
        else BigButton("Anladım ›", C.accent) { onResult(VAns(q, true)) }
    })
}

/** Ders ekranının üstünde: 🚀 Öğrenme yolu */
@Composable
fun PathTile(stars: Int, max: Int, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(C.accent).clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("🚀", fontSize = 30.sp)
        Column(Modifier.weight(1f)) {
            Text("Öğrenme yolu", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Text("Konu konu öğren, yıldız topla · ⭐ $stars / $max", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp)
        }
        Text("›", color = Color.White, fontSize = 26.sp)
    }
}

/** 🪜 Kitaptaki örnek, çözümüyle adım adım (puanlanmaz): soru → her "Sonraki adım"da çözümün bir satırı */
@Composable
private fun ExampleQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val lines = d.optString("sol").split("\n").map { it.trim() }.filter { it.isNotBlank() }
        .let { l -> if (l.isNotEmpty() && d.optString("expr").isNotBlank() && l.first().replace(" ", "") == d.optString("expr").replace(" ", "")) l.drop(1) else l }
    var shown by remember(q.i) { mutableIntStateOf(0) }
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(C.surface2).border(2.dp, C.good.copy(alpha = 0.45f), RoundedCornerShape(20.dp)).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("🪜 Örnek · nasıl çözülür?", 12)
            Text(d.optString("q"), color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            d.optString("expr").takeIf { it.isNotBlank() }?.let { MathText(it, 22.sp, bold = true, center = true) }
            Figure(d)
            if (shown > 0) MathSolution(lines.take(shown).joinToString("\n"))
            if (shown >= lines.size) d.optString("answer").takeIf { it.isNotBlank() }?.let {
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(C.good.copy(alpha = 0.18f)).padding(10.dp)) { MathText("Ergebnis: $it", 18.sp, bold = true) }
            }
        }
    }, actions = {
        if (shown < lines.size) BigButton("Sonraki adım ›  (${shown + 1}/${lines.size})", C.surface2) { shown++ }
        else BigButton("Anladım, şimdi ben deneyeyim ›", C.accent) { onResult(VAns(q, true)) }
    })
}
