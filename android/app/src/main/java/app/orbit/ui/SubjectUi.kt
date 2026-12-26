package app.orbit.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.Lang
import app.orbit.data.MDeck
import app.orbit.data.MItem
import app.orbit.data.MathEval
import app.orbit.data.Store
import app.orbit.data.SubjectItems
import app.orbit.data.VAns
import app.orbit.data.VQ
import app.orbit.data.Vocab
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

// ---------------- Dersler ----------------

/** code: study_items / vocab_decks.subject değeri */
data class Subj(val code: String, val icon: String, val name: String, val de: String, val note: String)

val SUBJECTS = listOf(
    Subj("deu", "📖", "Almanca", "Deutsch", "Begriffe, Grammatik, Rechtschreibung, Lesen"),
    Subj("bio", "🧬", "Biyoloji", "Biologie", "Begriffe, Beschriften, Zuordnen, Abläufe"),
    Subj("geo", "🌍", "Coğrafya", "Erdkunde", "Begriffe, Karten, Klima, Landschaften"),
    Subj("phys", "⚡", "Fizik", "Physik", "Größen, Formeln, Einheiten, Rechnen"),
    Subj("hist", "🏛️", "Tarih", "Geschichte", "Begriffe, Zeitleiste, Personen, Ursachen"),
    Subj("eth", "⚖️", "Etik", "Ethik", "Begriffe, Argumente, Dilemmata"),
)

fun subjectIcon(code: String?): String = when (code) {
    "math" -> "➗"; "fr" -> "🇫🇷"; "en" -> "🇬🇧"; null, "" -> "📝"
    else -> SUBJECTS.firstOrNull { it.code == code }?.icon ?: "📝"
}

/** Üst başlık: Öğren ekranındaki sayfaya göre */
fun studyTitle(page: String): String = when {
    page == "math" -> "Matematik"
    page == "path:math" -> "Matematik"
    page.startsWith("path:") -> SUBJECTS.firstOrNull { it.code == page.removePrefix("path:") }?.name ?: "Ders"
    page.startsWith("subj:") -> SUBJECTS.firstOrNull { it.code == page.removePrefix("subj:") }?.name ?: "Ders"
    else -> Lang.name
}

/** Kitap içeriğinden gelen soru türleri ve kartlardan üretilenler */
val SUBJ_TYPES = setOf("begriff", "wahl", "luecke", "rf", "reihe", "gruppe", "beschrift", "rechnen", "frei")
val SUBJ_METHODS = SUBJ_TYPES + setOf("b_flip", "b_write", "b_wahl", "b_match", "b_luecke", "b_rf")

fun subjMethodName(m: String, code: String? = null): String = when (m) {
    "b_flip" -> "🃏 Begriff-Karte"; "b_write", "begriff" -> "✍️ Begriff schreiben"; "b_wahl", "wahl" -> "✅ Seçmeli"
    "b_match" -> "🔗 Eşleştir"; "b_luecke", "luecke" -> "🕳️ Lückentext"; "b_rf", "rf" -> "✔️ Richtig oder falsch?"
    "reihe" -> if (code == "hist") "📅 Zeitleiste" else "🔢 Reihenfolge"; "gruppe" -> "🗂️ Zuordnen"
    "beschrift" -> if (code == "geo") "🗺️ Karte beschriften" else "🏷️ Beschriften"; "rechnen" -> "🧮 Rechnen"; "frei" -> "💬 Erklären"
    else -> m
}

/** Çalışma yöntemleri: anahtar, ad, açıklama */
private fun modes(code: String) = listOf(
    Triple("kart", "🃏 Begriffe lernen", "Kart çevir, iki yön"),
    Triple("schreiben", "✍️ Begriff schreiben", "Tanım → terimi yaz"),
    Triple("wahl", "✅ Seçmeli test", "Tanım ↔ terim"),
    Triple("match", "🔗 Eşleştir", "5 çift"),
    Triple("luecke", "🕳️ Lückentext", "Boşluk doldur"),
    Triple("rf", "✔️ Richtig / Falsch", "Doğru mu, yanlış mı?"),
    Triple("reihe", subjMethodName("reihe", code), if (code == "hist") "Olayları sıraya koy" else "Adımları sırala"),
    Triple("gruppe", "🗂️ Zuordnen", "Gruplara ayır"),
    Triple("beschrift", subjMethodName("beschrift", code), "Resimde işaretle"),
    Triple("rechnen", "🧮 Rechnen", "Gegeben – Gesucht – Formel"),
    Triple("frei", "💬 Erklären", "Kendi cümlelerinle"),
)

private fun JSONArray?.strs(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }

/** Bilmediği önce, yeni sonra, bildiği en son (kendi içinde karışık) */
private fun ordered(items: List<MItem>) = items.shuffled().sortedBy { when (it.last) { false -> 0; null -> 1; true -> 2 } }

private fun bq(it: MItem, method: String, k: Int, dir: String = "d2t", data: JSONObject = it.data) = VQ(method, dir = dir, i = k, item = it.id, data = data)

/** Bir yöntem için soru listesi */
private fun build(mode: String, all: List<MItem>, dirPref: String, limit: Int): List<VQ> {
    val bs = ordered(all.filter { it.type == "begriff" })
    val pool = all.filter { it.type == "begriff" }.map { it.data }
    fun dir() = when (dirPref) { "t2d" -> "t2d"; "d2t" -> "d2t"; else -> if (Math.random() < 0.5) "t2d" else "d2t" }
    val out = ArrayList<Pair<MItem, (Int) -> VQ>>()
    fun add(it: MItem, f: (Int) -> VQ) { out.add(it to f) }
    fun luecke(it: MItem): Boolean {
        val t = it.data.optString("term"); val ex = it.data.optString("ex")
        return t.length >= 3 && ex.contains(t, true)
    }
    when (mode) {
        "kart" -> bs.forEach { b -> add(b) { k -> bq(b, "b_flip", k, dir()) } }
        "schreiben" -> bs.forEach { b -> add(b) { k -> bq(b, "b_write", k) } }
        "wahl" -> {
            if (pool.size >= 4) bs.forEach { b -> add(b) { k -> val d = dir(); bq(b, "b_wahl", k, d, SubjectItems.withOptions(b.data, pool, d)) } }
            ordered(all.filter { it.type == "wahl" }).forEach { w -> add(w) { k -> bq(w, "wahl", k) } }
        }
        "match" -> if (bs.size >= 3) bs.forEach { b -> add(b) { k -> bq(b, "b_match", k) } }
        "luecke" -> {
            ordered(all.filter { it.type == "luecke" }).forEach { w -> add(w) { k -> bq(w, "luecke", k) } }
            bs.filter(::luecke).forEach { b -> add(b) { k -> bq(b, "b_luecke", k) } }
        }
        "rf" -> {
            ordered(all.filter { it.type == "rf" }).forEach { w -> add(w) { k -> bq(w, "rf", k) } }
            if (pool.size >= 2) bs.forEach { b ->
                add(b) { k ->
                    val other = pool.filter { it.optString("term") != b.data.optString("term") }.random()
                    val ok = Math.random() < 0.5
                    bq(b, "b_rf", k, data = JSONObject(b.data.toString()).put("_def", if (ok) b.data.optString("def") else other.optString("def")).put("_ok", ok).put("_of", if (ok) "" else other.optString("term")))
                }
            }
        }
        "mix" -> {
            for (it in ordered(all)) when (it.type) {
                "begriff" -> add(it) { k ->
                    val r = Math.random()
                    when {
                        r < 0.35 && pool.size >= 4 -> { val d = dir(); bq(it, "b_wahl", k, d, SubjectItems.withOptions(it.data, pool, d)) }
                        r < 0.55 && luecke(it) -> bq(it, "b_luecke", k)
                        else -> bq(it, "b_write", k)
                    }
                }
                "frei" -> {}
                else -> add(it) { k -> bq(it, it.type, k) }
            }
        }
        else -> ordered(all.filter { it.type == mode }).forEach { w -> add(w) { k -> bq(w, mode, k) } }
    }
    var list = out.distinctBy { it.first.id to mode }.take(limit)
    // eşleştirme 5'erli gruplar halinde gelir; yarım kalan son grup ≥3 olsun
    if (mode == "match" && list.size % 5 in 1..2 && list.size > 5) list = list.take(list.size - list.size % 5)
    val qs = list.mapIndexed { k, (_, f) -> f(k) }
    return if (mode == "match") qs else qs.shuffled().mapIndexed { k, q -> q.copy(i = k) }
}

private fun count(mode: String, all: List<MItem>): Int {
    val b = all.count { it.type == "begriff" }
    return when (mode) {
        "kart", "schreiben" -> b
        "wahl" -> (if (b >= 4) b else 0) + all.count { it.type == "wahl" }
        "match" -> if (b >= 3) b else 0
        "luecke" -> all.count { it.type == "luecke" } + all.count { it.type == "begriff" && it.data.optString("term").length >= 3 && it.data.optString("ex").contains(it.data.optString("term"), true) }
        "rf" -> all.count { it.type == "rf" } + (if (b >= 2) b else 0)
        else -> all.count { it.type == mode }
    }
}

private object SubjPrefs {
    fun dir(): String = Store.prefs().getString("subjDir", "mix") ?: "mix"
    fun setDir(v: String) = Store.prefs().edit().putString("subjDir", v).apply()
    fun size(): Int = Store.prefs().getInt("subjSize", 20)
    fun setSize(v: Int) = Store.prefs().edit().putInt("subjSize", v).apply()
}

@Composable
private fun Chip(label: String, on: Boolean, onClick: () -> Unit) {
    Box(Modifier.clip(RoundedCornerShape(20.dp)).background(if (on) C.accent else C.surface2).clickable(onClick = onClick)
        .padding(horizontal = 12.dp, vertical = 7.dp)) { Text(label, color = if (on) Color.White else C.text, fontSize = 13.sp) }
}

// ---------------- Ders ekranı (telefon) ----------------
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SubjectScreen(code: String, onStart: (VRun) -> Unit, onPath: () -> Unit = {}) {
    val subj = SUBJECTS.firstOrNull { it.code == code } ?: return
    val all by SubjectItems.state.collectAsState()
    var note by remember(code) { mutableStateOf<String?>(null) }
    var open by remember(code) { mutableStateOf<MDeck?>(null) }
    val picked = remember(code) { mutableStateListOf<String>() }
    var dir by remember { mutableStateOf(SubjPrefs.dir()) }
    var size by remember { mutableStateOf(SubjPrefs.size()) }
    LaunchedEffect(code) { SubjectItems.cached(code); note = withContext(Dispatchers.IO) { SubjectItems.load(code) } }
    val ds = all[code]?.map { d -> d.copy(items = d.items.filter { it.type !in LEARN_METHODS }) }
    if (open == null) {
        LxHero(code, subj.name, ds?.firstOrNull { !it.book.isNullOrBlank() }?.book ?: subj.de, null) { LxNav.toLessons() }
        LxTabs(listOf("Öğrenme yolu", "Konular"), 1) { if (it == 0) onPath() }
    } else Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = { open = null }) { Text("‹ Geri") }
        Title(open?.name ?: subj.de)
    }
    if (ds == null) { Muted(note ?: "Yükleniyor…"); return }
    if (ds.isEmpty()) {
        Card { Column(Modifier.padding(4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("📚 Kitap bekleniyor", color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
            Muted("Kitap eklenince konular, terim kartları ve sorular burada görünecek. (${subj.note})", 13)
        } }
        return
    }

    @Composable
    fun Modes(items: List<MItem>, title: String, deckIds: List<String>) {
        fun start(mode: String) {
            val qs = build(mode, items, dir, if (mode == "kart" || size <= 0) Int.MAX_VALUE else size)
            if (qs.isEmpty()) return
            onStart(VRun(qs, "subj_$mode", dir, deckIds, title, subject = code,
                regen = { build(mode, items, dir, if (mode == "kart" || size <= 0) Int.MAX_VALUE else size) }))
        }
        Card {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val done = items.count { it.last != null }; val right = items.count { it.last == true }
                Muted("${items.size} soru · ${done} çalışıldı" + (if (done > 0) " · %${right * 100 / done} doğru" else ""), 13)
                if (items.any { it.type == "begriff" }) {
                    Muted("Kart yönü", 12)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        for ((k, l) in listOf("t2d" to "Begriff → Definition", "d2t" to "Definition → Begriff", "mix" to "🔀 Karışık"))
                            Chip(l, dir == k) { dir = k; SubjPrefs.setDir(k) }
                    }
                }
                Muted("Soru sayısı", 12)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for ((k, l) in listOf(10 to "10", 20 to "20", 30 to "30", 0 to "Hepsi")) Chip(l, size == k) { size = k; SubjPrefs.setSize(k) }
                }
            }
        }
        val list = modes(code).map { (k, l, d) -> Triple(k, l, d) to count(k, items) }.filter { it.second > 0 }
        for (row in list.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((m, n) in row) {
                Column(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).background(C.surface).border(1.dp, C.line, RoundedCornerShape(20.dp))
                    .clickable { start(m.first) }.padding(12.dp)) {
                    Text(m.second, color = C.text, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                    Muted("${m.third} · $n", 11)
                }
            }
            if (row.size == 1) Spacer(Modifier.weight(1f))
        }
        if (items.size > 1) BigButton("🎲 Karışık test", C.accent) { start("mix") }
        Muted("Kendi çalışman süre kazandırmaz. Bilmediğin sorular daha sık gelir.", 12)
    }

    val o = open
    if (o != null) { Modes(o.items, o.name, listOf(o.id)); return }
    PathTile(ds.sumOf { it.stars }, ds.size * 3, onPath)
    if (picked.isNotEmpty()) {
        val sel = ds.filter { it.id in picked }
        Text("${sel.size} konu seçili", color = C.muted, fontSize = 12.sp)
        Modes(sel.flatMap { it.items }, "Karışık · ${subj.de}", picked.toList())
        TextButton(onClick = { picked.clear() }) { Text("Seçimi temizle") }
    }
    for ((unit, list) in ds.groupBy { it.unit }) {
        Text((if (unit > 0) "Kapitel $unit · " else "") + (list.first().book ?: ""), color = C.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        for (d in list) Card(Modifier.clickable { open = d }) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(d.name, color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
                    val b = d.items.count { it.type == "begriff" }
                    val pct = if (d.done == 0) null else d.right * 100 / d.done
                    Muted((if (b > 0) "$b terim · " else "") + "${d.items.size} soru" + (pct?.let { " · %$it doğru" } ?: ""), 12)
                }
                val on = d.id in picked
                Box(Modifier.clip(RoundedCornerShape(14.dp)).background(if (on) C.accent else C.surface2).clickable { if (on) picked.remove(d.id) else picked.add(d.id) }
                    .padding(horizontal = 10.dp, vertical = 6.dp)) { Text(if (on) "✓" else "+", color = if (on) Color.White else C.text, fontSize = 15.sp) }
            }
        }
    }
    note?.let { Muted(it, 12) }
    Muted("Konuya dokun: çalışma yöntemini seç. + ile birden fazla konuyu seçip karışık çalış.", 12)
}

// ---------------- Sorular ----------------

private fun refLabel(d: JSONObject): String? {
    val r = d.optJSONObject("ref") ?: return d.optString("src").takeIf { it.isNotBlank() }
    val p = r.optString("page"); val n = r.optString("nr")
    return listOfNotNull(r.optString("book").takeIf { it.isNotBlank() }, p.takeIf { it.isNotBlank() }?.let { "S. $it" }, n.takeIf { it.isNotBlank() }?.let { "Nr. $it" }).joinToString(" · ").ifBlank { null }
}

@Composable
private fun Head(d: JSONObject, label: String?, text: String, big: Boolean = false, img: Boolean = true) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.padding(end = 36.dp)) {
            label?.let { Muted(it, 12) }
            Spacer(Modifier.weight(1f))
            refLabel(d)?.let { Muted(it, 11) }
        }
        if (text.isNotBlank()) Text(text, color = C.text, fontSize = if (big) 22.sp else 17.sp, fontWeight = if (big) FontWeight.Bold else FontWeight.Normal,
            textAlign = if (big) TextAlign.Center else TextAlign.Start, modifier = Modifier.fillMaxWidth())
        if (img) Figure(d)
    }
}

@Composable
private fun Verdict(f: Double, right: String? = null, sol: String? = null, math: Boolean = false) {
    Text(when { f >= 0.999 -> "✓ Doğru!"; f > 0 -> "≈ Kısmen doğru"; else -> "✗ Yanlış" },
        color = when { f >= 0.999 -> C.good; f > 0 -> C.warn; else -> C.bad }, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
    if (f < 0.999 && !right.isNullOrBlank()) Text("Doğrusu: $right", color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
    sol?.takeIf { it.isNotBlank() }?.let { Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.surface2).padding(10.dp)) {
        Muted("Açıklama", 11); Spacer(Modifier.height(4.dp))
        if (math) MathSolution(it) else Text(it, color = C.text, fontSize = 14.sp)
    } }
}

/** Terim kartının arka yüzü: tanım, örnek, ek bilgiler (Formelzeichen, Einheit, Jahr …) */
@Composable
private fun BegriffInfo(d: JSONObject, showTerm: Boolean, showDef: Boolean) {
    if (showTerm) Text(d.optString("term"), color = C.text, fontSize = 22.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    if (showDef) Text(d.optString("def"), color = C.text, fontSize = 16.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    d.optJSONObject("info")?.let { info ->
        for (k in info.keys()) Text("$k: ${info.optString(k)}", color = C.muted, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    }
    d.optString("ex").takeIf { it.isNotBlank() }?.let { Text("„$it“", color = C.muted, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) }
}

private fun ok(r: Vocab.Check?) = r?.grade == Vocab.Grade.OK || r?.grade == Vocab.Grade.NEAR
private fun checkAny(given: String, d: JSONObject): Vocab.Check {
    val alts = listOf(d.optString("term")) + d.optJSONArray("alt").strs()
    var best = Vocab.check(given, alts.first())
    for (a in alts.drop(1)) { val c = Vocab.check(given, a); if (ok(c)) return c; if (c.grade == Vocab.Grade.CLOSE) best = c }
    return best
}

@Composable
fun SubjQ(q: VQ, onResult: (VAns) -> Unit) {
    when (q.method) {
        "b_flip" -> FlipB(q, onResult)
        "b_write", "begriff" -> WriteB(q, onResult)
        "b_wahl", "wahl" -> ChoiceQ(q, onResult)
        "b_rf", "rf" -> TfQ(q, onResult)
        "b_luecke", "luecke" -> GapQ(q, onResult)
        "reihe" -> SeqQ(q, onResult)
        "gruppe" -> GroupQ(q, onResult)
        "beschrift" -> LabelQ(q, onResult)
        "rechnen" -> CalcQ(q, onResult)
        "frei" -> FreeQ(q, onResult)
        else -> FlipB(q, onResult)
    }
}

@Composable
private fun FlipB(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val termFront = q.dir != "d2t"
    var back by remember { mutableStateOf(false) }
    QLayout(body = {
        Column(Modifier.fillMaxWidth().heightIn(min = 220.dp).clip(RoundedCornerShape(22.dp)).background(C.surface2)
            .border(2.dp, if (back) C.accent else C.line, RoundedCornerShape(22.dp)).clickable { back = !back }.padding(18.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically)) {
            if (!back) {
                // Ön yüz: sadece soru
                Muted(if (termFront) "Begriff · Was bedeutet das?" else "Definition · Welcher Begriff ist das?", 12)
                if (termFront) Text(d.optString("term"), color = C.text, fontSize = 28.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                else Text(d.optString("def"), color = C.text, fontSize = 18.sp, textAlign = TextAlign.Center)
                Muted("Çevirmek için dokun", 12)
            } else {
                // Arka yüz: cevap büyük, soru küçük
                Muted("Cevap", 12)
                if (termFront) {
                    Text(d.optString("term"), color = C.muted, fontSize = 15.sp, textAlign = TextAlign.Center)
                    Text(d.optString("def"), color = C.text, fontSize = 19.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center)
                } else {
                    Text(d.optString("term"), color = C.text, fontSize = 28.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                    d.optJSONArray("alt")?.strs()?.takeIf { it.isNotEmpty() }?.let { Muted("auch: " + it.joinToString(", "), 12) }
                }
                BegriffInfo(d, showTerm = false, showDef = false)
            }
        }
        if (back) Figure(d)
    }, actions = {
        if (!back) BigButton("Cevabı göster", C.accent) { back = true }
        else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            BigButton("✗ Bilmiyorum", C.bad, modifier = Modifier.weight(1f)) { onResult(VAns(q, false)) }
            BigButton("✓ Biliyorum", C.good, modifier = Modifier.weight(1f)) { onResult(VAns(q, true)) }
        }
    })
}

@Composable
private fun WriteB(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var res by remember { mutableStateOf<Vocab.Check?>(null) }
    var given by remember { mutableStateOf("") }
    /** "çok yaklaştın" bir kez uyarır; ikinci denemede sonuç kesinleşir */
    fun submit(giveUp: Boolean) {
        val again = res?.grade == Vocab.Grade.CLOSE
        given = input.text
        res = if (giveUp) Vocab.Check(Vocab.Grade.WRONG, null)
              else checkAny(input.text, d).let { if (again && it.grade == Vocab.Grade.CLOSE) Vocab.Check(Vocab.Grade.WRONG, null) else it }
    }
    val r = res
    QLayout(body = {
        Head(d, "Welcher Begriff ist gemeint?", d.optString("def"), img = r != null)
        if (r != null && r.grade != Vocab.Grade.CLOSE) {
            Verdict(if (ok(r)) 1.0 else 0.0, d.optString("term"))
            r.note?.let { Muted(it, 12) }
            BegriffInfo(d, showTerm = false, showDef = false)
        }
        if (r?.grade == Vocab.Grade.CLOSE) Text("≈ ${r.note} Bir daha bak.", color = C.warn, fontSize = 14.sp)
        OutlinedTextField(input, { if (r == null || r.grade == Vocab.Grade.CLOSE) input = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("Begriff") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { if (input.text.isNotBlank()) submit(false) }))
        if (r == null || r.grade == Vocab.Grade.CLOSE) CharRow(false, input) { input = it }
    }, actions = {
        if (r == null || r.grade == Vocab.Grade.CLOSE) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { submit(true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum", color = C.text) }
            BigButton("Kontrol et", enabled = input.text.isNotBlank(), modifier = Modifier.weight(1f)) { submit(false) }
        } else DevamButton() { onResult(VAns(q, ok(r), given)) }
    })
}

@Composable
private fun Option(text: String, state: Int, enabled: Boolean, onClick: () -> Unit) {
    val bg = when (state) { 1 -> C.accent.copy(alpha = 0.3f); 2 -> C.good.copy(alpha = 0.3f); 3 -> C.bad.copy(alpha = 0.3f); else -> C.surface2 }
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(bg).border(1.dp, if (state == 1) C.accent else C.line, RoundedCornerShape(16.dp))
        .clickable(enabled = enabled, onClick = onClick).padding(12.dp)) { Text(text, color = C.text, fontSize = 16.sp) }
}

@Composable
private fun ChoiceQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val fromB = q.method == "b_wahl"
    val t2d = q.dir == "t2d"
    val question = when { !fromB -> d.optString("q"); t2d -> d.optString("term"); else -> d.optString("def") }
    val opts = remember(q.i) {
        if (fromB) (listOf(d.optString(if (t2d) "def" else "term") to true) + d.optJSONArray("_opts").strs().map { it to false }).shuffled()
        else d.optJSONArray("options").strs().mapIndexed { k, s -> s to (k == d.optInt("answer")) }.shuffled()
    }
    var pick by remember { mutableStateOf<Int?>(null) }
    var done by remember { mutableStateOf(false) }
    val right = pick?.let { opts[it].second } == true
    QLayout(body = {
        Head(d, if (!fromB) null else if (t2d) "Was bedeutet dieser Begriff?" else "Welcher Begriff passt?", question, big = fromB && t2d, img = !fromB || done)
        opts.forEachIndexed { k, (s, r) -> Option("${'A' + k}) $s", when { done && r -> 2; done && pick == k -> 3; pick == k -> 1; else -> 0 }, !done) { pick = k } }
        if (done) {
            Verdict(if (right) 1.0 else 0.0, null, d.optString("sol"))
            if (fromB) BegriffInfo(d, showTerm = !t2d, showDef = false)
            // Her seçenek için kısa açıklama: doğru olan neden doğru, diğerleri ne anlama geliyor
            val notes: List<Pair<String, String>> = if (fromB) {
                val w = d.optJSONObject("_why")
                opts.mapNotNull { (s, r) ->
                    val txt = if (r) (if (t2d) "${d.optString("term")} = $s" else "$s = ${d.optString("def")}") else w?.optString(s)?.takeIf { it.isNotBlank() }?.let { if (t2d) "Das ist: $it" else "$s = $it" }
                    txt?.let { s to it }
                }
            } else {
                val why = d.optJSONArray("why")
                val all = d.optJSONArray("options").strs()
                if (why == null) emptyList() else opts.mapNotNull { (s, _) -> why.optString(all.indexOf(s)).takeIf { it.isNotBlank() }?.let { s to it } }
            }
            if (notes.isNotEmpty()) Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.surface2).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Muted("Seçenekler", 11)
                for ((s, n) in notes) {
                    val ok = opts.firstOrNull { it.first == s }?.second == true
                    Text((if (ok) "✓ " else "✗ ") + s, color = if (ok) C.good else C.text, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                    Text(n, color = C.muted, fontSize = 13.sp)
                }
            }
        }
    }, actions = {
        if (!done) BigButton("Cevabı onayla", enabled = pick != null) { done = true }
        else DevamButton() { onResult(VAns(q, right, pick?.let { opts[it].first })) }
    })
}

@Composable
private fun TfQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val fromB = q.method == "b_rf"
    val stmt = if (fromB) "${d.optString("term")}: ${d.optString("_def")}" else d.optString("s")
    val truth = if (fromB) d.optBoolean("_ok") else d.optBoolean("answer")
    var pick by remember { mutableStateOf<Boolean?>(null) }
    QLayout(body = {
        Head(d, "Richtig oder falsch?", stmt, img = !fromB)
        pick?.let { p ->
            val bSol = if (!fromB) d.optString("sol") else if (truth) "${d.optString("term")} = ${d.optString("def")}"
                else "Richtig wäre: ${d.optString("term")} = ${d.optString("def")}" + (d.optString("_of").takeIf { it.isNotBlank() }?.let { "\nDie angezeigte Beschreibung passt zu: $it" } ?: "")
            Verdict(if (p == truth) 1.0 else 0.0, if (truth) "Richtig" else "Falsch", bSol)
        }
    }, actions = {
        if (pick == null) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            BigButton("✗ Falsch", C.bad, modifier = Modifier.weight(1f)) { pick = false }
            BigButton("✓ Richtig", C.good, modifier = Modifier.weight(1f)) { pick = true }
        } else DevamButton() { onResult(VAns(q, pick == truth, if (pick == true) "richtig" else "falsch")) }
    })
}

/** "Die [[Zelle|Zellen]] ist …" → metin parçaları ve boşlukların kabul edilen cevapları */
private fun gaps(text: String): Pair<List<String>, List<List<String>>> {
    val parts = ArrayList<String>(); val ans = ArrayList<List<String>>()
    var rest = text
    while (true) {
        val a = rest.indexOf("[["); val b = if (a >= 0) rest.indexOf("]]", a) else -1
        if (a < 0 || b < 0) { parts.add(rest); break }
        parts.add(rest.substring(0, a)); ans.add(rest.substring(a + 2, b).split('|').map { it.trim() }); rest = rest.substring(b + 2)
    }
    return parts to ans
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GapQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val (parts, ans) = remember(q.i) {
        if (q.method == "b_luecke") {
            val t = d.optString("term"); val ex = d.optString("ex"); val k = ex.indexOf(t, ignoreCase = true)
            listOf(ex.substring(0, k), ex.substring(k + t.length)) to listOf(listOf(t) + d.optJSONArray("alt").strs())
        } else gaps(d.optString("text"))
    }
    val inputs = remember(q.i) { mutableStateListOf<String>().apply { repeat(ans.size) { add("") } } }
    var res by remember { mutableStateOf<List<Boolean>?>(null) }
    val bank = remember(q.i) { if (d.has("bank")) (ans.map { it.first() } + d.optJSONArray("bank").strs()).distinctBy { it.trim().lowercase() }.shuffled() else emptyList() }
    QLayout(body = {
        Head(d, "Lückentext", if (q.method == "b_luecke") "Welcher Begriff fehlt?" else d.optString("q"))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp)) {
            Text(buildString { parts.forEachIndexed { k, p -> append(p); if (k < ans.size) append(" (${k + 1}) ____ ") } }, color = C.text, fontSize = 16.sp)
        }
        if (bank.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (w in bank) Box(Modifier.clip(RoundedCornerShape(14.dp)).background(C.surface2).clickable(enabled = res == null) {
                val k = inputs.indexOfFirst { it.isBlank() }; if (k >= 0) inputs[k] = w
            }.padding(horizontal = 10.dp, vertical = 6.dp)) { Text(w, color = C.text, fontSize = 14.sp) }
        }
        ans.forEachIndexed { k, a ->
            OutlinedTextField(inputs[k], { if (res == null) inputs[k] = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                label = { Text("(${k + 1})") }, isError = res?.get(k) == false)
            res?.let { r -> Text(if (r[k]) "✓" else "Doğrusu: ${a.first()}", color = if (r[k]) C.good else C.bad, fontSize = 13.sp) }
        }
        res?.let { r -> Verdict(r.count { it }.toDouble() / r.size.coerceAtLeast(1), null, d.optString("sol")) }
    }, actions = {
        if (res == null) BigButton("Kontrol et", enabled = inputs.any { it.isNotBlank() }) {
            res = ans.mapIndexed { k, a -> a.any { ok(Vocab.check(inputs[k], it)) } }
        } else DevamButton() {
            val r = res!!; val f = r.count { it }.toDouble() / r.size.coerceAtLeast(1)
            onResult(VAns(q, f >= 0.999, inputs.joinToString(" | "), f))
        }
    })
}

@Composable
private fun SeqQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val right = d.optJSONArray("items").strs()
    val years = d.optJSONArray("years").strs()
    val cur = remember(q.i) { mutableStateListOf<String>().apply { addAll(right.shuffled().let { if (it == right && right.size > 1) it.reversed() else it }) } }
    var done by remember { mutableStateOf(false) }
    fun score() = cur.indices.count { cur[it] == right[it] }.toDouble() / right.size.coerceAtLeast(1)
    QLayout(body = {
        Head(d, subjMethodName("reihe"), d.optString("q").ifBlank { "Bring in die richtige Reihenfolge." })
        cur.forEachIndexed { k, s ->
            val good = done && s == right[k]
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (!done) C.surface2 else if (good) C.good.copy(alpha = 0.25f) else C.bad.copy(alpha = 0.25f)).padding(8.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Text("${k + 1}.", color = C.muted, fontSize = 14.sp, modifier = Modifier.width(26.dp))
                Column(Modifier.weight(1f)) {
                    Text(s, color = C.text, fontSize = 15.sp)
                    if (done) { val j = right.indexOf(s); years.getOrNull(j)?.takeIf { it.isNotBlank() }?.let { Muted(it, 12) } }
                }
                if (!done) {
                    TextButton(onClick = { if (k > 0) { val t = cur[k - 1]; cur[k - 1] = s; cur[k] = t } }, enabled = k > 0) { Text("▲") }
                    TextButton(onClick = { if (k < cur.size - 1) { val t = cur[k + 1]; cur[k + 1] = s; cur[k] = t } }, enabled = k < cur.size - 1) { Text("▼") }
                }
            }
        }
        if (done) {
            Verdict(score(), null, d.optString("sol"))
            if (score() < 0.999) Muted("Doğru sıra: " + right.mapIndexed { k, s -> "${k + 1}. $s" + (years.getOrNull(k)?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: "") }.joinToString("  "), 13)
        }
    }, actions = {
        if (!done) BigButton("Kontrol et") { done = true }
        else DevamButton() { onResult(VAns(q, score() >= 0.999, cur.joinToString(" → "), score())) }
    })
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GroupQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val groups = d.optJSONArray("groups").strs()
    val its = remember(q.i) { d.optJSONArray("items")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty().shuffled() }
    val sel = remember(q.i) { mutableStateMapOf<Int, Int>() }
    var done by remember { mutableStateOf(false) }
    fun score() = its.indices.count { sel[it] == its[it].optInt("g") }.toDouble() / its.size.coerceAtLeast(1)
    QLayout(body = {
        Head(d, "Zuordnen", d.optString("q").ifBlank { "Ordne zu." })
        its.forEachIndexed { k, x ->
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(x.optString("t"), color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    groups.forEachIndexed { g, name ->
                        val on = sel[k] == g
                        val col = when { done && g == x.optInt("g") -> C.good; done && on -> C.bad; on -> C.accent; else -> C.surface }
                        Box(Modifier.clip(RoundedCornerShape(14.dp)).background(col).clickable(enabled = !done) { sel[k] = g }
                            .padding(horizontal = 10.dp, vertical = 6.dp)) { Text(name, color = if (on || done && g == x.optInt("g")) Color.White else C.text, fontSize = 13.sp) }
                    }
                }
            }
        }
        if (done) Verdict(score(), null, d.optString("sol"))
    }, actions = {
        if (!done) BigButton("Kontrol et", enabled = sel.size == its.size) { done = true }
        else DevamButton() { onResult(VAns(q, score() >= 0.999, its.indices.joinToString("; ") { "${its[it].optString("t")}: ${groups.getOrElse(sel[it] ?: -1) { "?" }}" }, score())) }
    })
}

/** 🏷️ Resimde işaretli yerlere doğru adı ver (Zelle, Karte, Blüte …) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LabelQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val marks = remember(q.i) { d.optJSONArray("marks")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty() }
    val labels = remember(q.i) { (marks.map { it.optString("a") } + d.optJSONArray("extra").strs()).distinct().shuffled() }
    val sel = remember(q.i) { mutableStateMapOf<Int, String>() }
    var done by remember { mutableStateOf(false) }
    val src = d.optString("img")
    val bmp = rememberImage(src)
    fun score() = marks.indices.count { sel[it] == marks[it].optString("a") }.toDouble() / marks.size.coerceAtLeast(1)
    QLayout(body = {
        Head(d, subjMethodName("beschrift"), d.optString("q").ifBlank { "Beschrifte die markierten Stellen." }, img = false)
        if (bmp != null) BoxWithConstraints(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White)) {
            val w = maxWidth; val h = w * (bmp.height.toFloat() / bmp.width.coerceAtLeast(1))
            Image(bmp, null, contentScale = ContentScale.FillWidth, modifier = Modifier.fillMaxWidth().aspectRatio(bmp.width.toFloat() / bmp.height.coerceAtLeast(1)))
            marks.forEachIndexed { k, m ->
                val good = done && sel[k] == m.optString("a")
                Box(Modifier.offset(x = w * m.optDouble("x", 0.5).toFloat() - 12.dp, y = h * m.optDouble("y", 0.5).toFloat() - 12.dp).size(24.dp).clip(CircleShape)
                    .background(if (!done) C.accent else if (good) C.good else C.bad), contentAlignment = Alignment.Center) {
                    Text("${k + 1}", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        marks.forEachIndexed { k, m ->
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("${k + 1} → " + (sel[k] ?: "…") + if (done && sel[k] != m.optString("a")) "   ✗ ${m.optString("a")}" else if (done) "   ✓" else "",
                    color = if (!done) C.text else if (sel[k] == m.optString("a")) C.good else C.bad, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
                if (!done) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (l in labels) Chip(l, sel[k] == l) { sel[k] = l }
                }
            }
        }
        if (done) Verdict(score(), null, d.optString("sol"))
    }, actions = {
        if (!done) BigButton("Kontrol et", enabled = sel.size == marks.size) { done = true }
        else DevamButton() { onResult(VAns(q, score() >= 0.999, marks.indices.joinToString("; ") { "${it + 1}: ${sel[it]}" }, score())) }
    })
}

/** 🧮 Physik: Gegeben – Gesucht – Formel, sonuç sayı olarak (birim gösterilir) */
@Composable
private fun CalcQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var f by remember { mutableStateOf<Double?>(null) }
    val unit = d.optString("unit")
    fun right(): Boolean {
        val exp = d.optString("answer")
        val tol = d.optDouble("tol", 0.0)
        if (tol > 0) { val g = MathEval.eval(input.text) ?: return false; val e = MathEval.eval(exp) ?: return false; return kotlin.math.abs(g - e) <= tol }
        return MathEval.sameNumber(input.text.replace(unit, "").trim(), exp)
    }
    QLayout(body = {
        Head(d, "Rechnen", d.optString("q"))
        listOf("Gegeben" to d.optString("given"), "Gesucht" to d.optString("sought")).filter { it.second.isNotBlank() }.forEach { (k, v) ->
            Row { Text("$k: ", color = C.muted, fontSize = 14.sp); MathText(v, 15.sp) }
        }
        if (f != null) d.optString("formula").takeIf { it.isNotBlank() }?.let { Row { Text("Formel: ", color = C.muted, fontSize = 14.sp); MathText(it, 15.sp) } }
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(input, { if (f == null) input = it }, singleLine = true, modifier = Modifier.weight(1f), label = { Text("Ergebnis") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text, imeAction = ImeAction.Done))
            if (unit.isNotBlank()) Text("  $unit", color = C.text, fontSize = 17.sp)
        }
        f?.let { Verdict(it, d.optString("answer") + if (unit.isNotBlank()) " $unit" else "", d.optString("sol"), math = true) }
    }, actions = {
        if (f == null) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { f = 0.0 }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum", color = C.text) }
            BigButton("Kontrol et", enabled = input.text.isNotBlank(), modifier = Modifier.weight(1f)) { f = if (right()) 1.0 else 0.0 }
        } else DevamButton() { onResult(VAns(q, (f ?: 0.0) >= 0.999, input.text, f)) }
    })
}

/** 💬 Açık soru: örnek cevap + kontrol listesi; kendi çalışmasında çocuk işaretler, testte ebeveyn puanlar */
@Composable
private fun FreeQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val checks = d.optJSONArray("check").strs()
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var sent by remember { mutableStateOf(false) }
    val tick = remember(q.i) { mutableStateListOf<Int>() }
    val inTest = q.sec >= 0
    QLayout(body = {
        Head(d, "Erklären", d.optString("q"))
        OutlinedTextField(input, { if (!sent) input = it }, modifier = Modifier.fillMaxWidth().heightIn(min = 130.dp),
            label = { Text("Cevabın") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (sent) Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.surface2).padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (inTest) Muted("Bu soruyu ebeveynin puanlayacak.", 12)
            else {
                Muted("Örnek cevap", 11); Text(d.optString("model"), color = C.text, fontSize = 15.sp)
                if (checks.isNotEmpty()) {
                    Muted("Cevabında bunlar var mı? İşaretle:", 11)
                    checks.forEachIndexed { k, c ->
                        Row(Modifier.fillMaxWidth().clickable { if (k in tick) tick.remove(k) else tick.add(k) }.padding(vertical = 4.dp)) {
                            Text(if (k in tick) "☑" else "☐", color = C.text, fontSize = 18.sp); Spacer(Modifier.width(8.dp)); Text(c, color = C.text, fontSize = 14.sp)
                        }
                    }
                }
            }
        }
    }, actions = {
        if (!sent) BigButton("Teslim et", enabled = input.text.isNotBlank()) { sent = true }
        else DevamButton() {
            val f = if (inTest) 0.0 else if (checks.isEmpty()) 1.0 else tick.size.toDouble() / checks.size
            onResult(VAns(q, !inTest && f >= 0.999, input.text, f))
        }
    })
}

/** 🔗 Eşleştir: 3–5 terim, solda terim sağda tanım */
@Composable
fun SubjMatchQ(group: List<VQ>, onResult: (List<VAns>) -> Unit) {
    val left = remember(group.first().i) { group.shuffled() }
    val right = remember(group.first().i) { group.shuffled() }
    var pickL by remember { mutableStateOf<Int?>(null) }
    val done = remember(group.first().i) { mutableStateMapOf<Int, Boolean>() } // q.i → ilk denemede doğru mu
    val matched = remember(group.first().i) { mutableStateListOf<Int>() }
    var flash by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(flash) { if (flash != null) { kotlinx.coroutines.delay(500); flash = null } }
    QLayout(body = {
        Muted("Begriff ile tanımını eşleştir", 13)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(0.4f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (q in left) {
                    val m = q.i in matched
                    Box(Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(14.dp))
                        .background(when { m -> C.good.copy(alpha = 0.25f); pickL == q.i -> C.accent.copy(alpha = 0.35f); else -> C.surface2 })
                        .clickable(enabled = !m) { pickL = q.i }.padding(8.dp), contentAlignment = Alignment.CenterStart) {
                        Text(q.data?.optString("term").orEmpty(), color = C.text, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                    }
                }
            }
            Column(Modifier.weight(0.6f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (q in right) {
                    val m = q.i in matched
                    Box(Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(14.dp))
                        .background(when { m -> C.good.copy(alpha = 0.25f); flash == q.i -> C.bad.copy(alpha = 0.35f); else -> C.surface2 })
                        .clickable(enabled = !m && pickL != null) {
                            val l = pickL ?: return@clickable
                            if (l == q.i) { matched.add(l); if (l !in done) done[l] = true; pickL = null }
                            else { done.putIfAbsent(l, false); flash = q.i }
                        }.padding(8.dp), contentAlignment = Alignment.CenterStart) {
                        Text(q.data?.optString("def").orEmpty().let { if (it.length > 110) it.take(108) + "…" else it }, color = C.text, fontSize = 12.sp)
                    }
                }
            }
        }
    }, actions = {
        if (matched.size == group.size) DevamButton() { onResult(group.map { VAns(it, done[it.i] != false) }) }
        else Muted("${matched.size} / ${group.size} eşleşti", 13)
    })
}

/** Sonuç ekranındaki "Yanlışlar" satırı */
fun subjText(q: VQ): Pair<String, String> {
    val d = q.data ?: return "" to ""
    return when (q.method) {
        "b_flip", "b_match", "b_rf" -> d.optString("term") to d.optString("def")
        "b_write", "begriff", "b_luecke" -> d.optString("def").take(80) to d.optString("term")
        "b_wahl" -> if (q.dir == "t2d") d.optString("term") to d.optString("def") else d.optString("def").take(80) to d.optString("term")
        "wahl" -> d.optString("q").take(80) to d.optJSONArray("options").strs().getOrElse(d.optInt("answer")) { "" }
        "rf" -> d.optString("s").take(80) to (if (d.optBoolean("answer")) "Richtig" else "Falsch")
        "luecke" -> d.optString("text").replace(Regex("\\[\\[([^|\\]]*)[^\\]]*]]"), "_$1_").take(90) to ""
        "reihe" -> d.optString("q").ifBlank { "Reihenfolge" } to d.optJSONArray("items").strs().joinToString(" → ")
        "rechnen" -> d.optString("q").take(80) to (d.optString("answer") + " " + d.optString("unit")).trim()
        else -> d.optString("q").take(80) to ""
    }
}
