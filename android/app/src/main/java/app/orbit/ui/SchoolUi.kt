package app.orbit.ui

import app.orbit.data.Lang
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.VAns
import app.orbit.data.VQ
import app.orbit.data.Vocab
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/** Okul testi soru türleri: fiil çekimi, sıfat tablosu, sıfat uyumu, cümle kur, okuma, yazma */
val SCHOOL_METHODS = setOf("conj", "adjtable", "adjagree", "order", "reading", "writing")

fun schoolMethodName(m: String) = when (m) {
    "conj" -> "🔤 Fiil çekimi"; "adjtable" -> "📊 Sıfat tablosu"; "adjagree" -> "🎨 Sıfat uyumu"
    "order" -> "🧩 Cümle kur"; "reading" -> "📖 Okuma"; "writing" -> "✍️ Yazma"; else -> m
}

@Composable
fun SchoolQ(q: VQ, onResult: (VAns) -> Unit) {
    when (q.method) {
        "conj" -> ConjQ(q, onResult)
        "adjtable" -> AdjTableQ(q, onResult)
        "adjagree" -> AdjAgreeQ(q, onResult)
        "order" -> OrderQ(q, onResult)
        "reading" -> ReadingQ(q, onResult)
        "writing" -> WritingQ(q, onResult)
    }
}

private fun JSONArray?.list(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }

/** Tek kelimelik cevap: tam doğru 1, aksan / küçük hata yarım puan */
private fun wordScore(given: String, expected: List<String>): Double {
    val g = Vocab.norm(given.replace("’", "'"))
    if (g.isEmpty()) return 0.0
    val ex = expected.map { Vocab.norm(it.replace("’", "'")) }
    if (ex.any { it == g }) return 1.0
    if (ex.any { Vocab.noAccent(it) == Vocab.noAccent(g) }) return 0.5
    return 0.0
}

private fun scoreColor(f: Double) = when { f >= 0.999 -> C.good; f > 0 -> C.warn; else -> C.bad }
private fun scoreText(f: Double, pts: Double): String {
    val got = f * pts
    fun n(x: Double) = "%.1f".format(Locale.US, x).removeSuffix(".0")
    return if (pts > 0) "${n(got)} / ${n(pts)} puan" else ""
}

@Composable
private fun Verdict(f: Double, pts: Double, right: String?) {
    val head = when { f >= 0.999 -> "✓ Doğru!"; f > 0 -> "≈ Kısmen doğru"; else -> "✗ Yanlış" }
    Text("$head  ${scoreText(f, pts)}", color = scoreColor(f), fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    right?.let { if (f < 0.999) Text("Doğrusu: $it", color = C.text, fontSize = 15.sp) }
}

@Composable
private fun Actions(checked: Boolean, canCheck: Boolean, onCheck: () -> Unit, onNext: () -> Unit) {
    if (!checked) BigButton("Kontrol et", enabled = canCheck, onClick = onCheck) else BigButton("Devam ›", onClick = onNext)
}

/** Boşluklu cümle: ___ yerine kutu */
@Composable
private fun Gap(sentence: String, fill: String?, color: Color = C.accent) {
    val parts = sentence.split("___")
    val shown = if (parts.size > 1) parts[0] + "［" + (fill?.ifBlank { null } ?: " … ") + "］" + parts.drop(1).joinToString("___") else sentence
    Text(shown, color = C.text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
}

/** 🔤 Fiil çekimi: "Les filles, vous ___ Flacky ? (voir)" */
@Composable
private fun ConjQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val tts = rememberTts()
    val answers = listOf(d.optString("answer")) + d.optJSONArray("alts").list()
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var f by remember { mutableStateOf<Double?>(null) }
    val full = d.optString("sentence").replace("___", answers.first())
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Muted("Fiili doğru çekimle yaz · (${d.optString("verb")})", 12)
            Gap(d.optString("sentence"), if (f != null) answers.first() else input.text)
            d.optString("de").takeIf { it.isNotBlank() && !imeOpen() }?.let { Muted("🇩🇪 $it", 13) }
        }
        f?.let { Verdict(it, q.points, answers.first()) }
        OutlinedTextField(input, { if (f == null) input = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            label = { Text("${d.optString("verb")} →") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None))
        if (f == null) CharRow(true, input) { input = it }
    }, actions = {
        Actions(f != null, input.text.isNotBlank(), onCheck = {
            f = wordScore(input.text, answers); if (Speak.on) tts.say(full, Lang.locale)
        }, onNext = { onResult(VAns(q, (f ?: 0.0) >= 0.999, input.text, f)) })
    })
}

/** 📊 Sıfat tablosu: tekil eril / dişil, çoğul eril / dişil */
@Composable
private fun AdjTableQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val forms = d.optJSONArray("forms").list()
    if (forms.size < 4) return
    val labels = listOf("♂ tekil (m. sg.)", "♀ tekil (f. sg.)", "♂ çoğul (m. pl.)", "♀ çoğul (f. pl.)")
    // Temel hâli (eril tekil) verilir, diğer üçü yazılır
    val inputs = remember { mutableStateListOf("", "", "", "") }
    var res by remember { mutableStateOf<List<Double>?>(null) }
    val f = res?.let { r -> r.drop(1).average() }
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Muted("Sıfatın dört hâlini yaz", 12)
            Text(d.optString("base"), color = C.text, fontSize = 24.sp, fontWeight = FontWeight.Bold)
            d.optString("de").takeIf { it.isNotBlank() }?.let { Muted("🇩🇪 $it", 13) }
        }
        f?.let { Verdict(it, q.points, null) }
        for (k in 0..3) {
            if (k == 0) Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(labels[0], color = C.muted, fontSize = 13.sp, modifier = Modifier.width(130.dp))
                Text(forms[0], color = C.text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            } else Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(labels[k], color = C.muted, fontSize = 13.sp, modifier = Modifier.width(130.dp))
                val r = res?.get(k)
                OutlinedTextField(inputs[k], { if (res == null) inputs[k] = it }, singleLine = true, modifier = Modifier.weight(1f),
                    isError = r != null && r < 0.999,
                    supportingText = if (r != null) { { Text(if (r >= 0.999) "✓" else "→ ${forms[k]}", color = scoreColor(r)) } } else null)
            }
        }
    }, actions = {
        Actions(res != null, (1..3).all { inputs[it].isNotBlank() }, onCheck = {
            res = listOf(1.0) + (1..3).map { wordScore(inputs[it], listOf(forms[it])) }
        }, onNext = { onResult(VAns(q, (f ?: 0.0) >= 0.999, (1..3).joinToString(" / ") { inputs[it] }, f)) })
    })
}

/** 🎨 Sıfat uyumu: sıfat ismin önüne mi arkasına mı, ve doğru hâli */
@Composable
private fun AdjAgreeQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val tts = rememberTts()
    val pos = d.optString("pos").takeIf { !d.isNull("pos") && it.isNotBlank() }
    val before = d.optString("before"); val after = d.optString("after")
    val nounRaw = after.trim().split(Regex("\\s+")).firstOrNull().orEmpty()
    val noun = nounRaw.trimEnd('.', ',', '!', '?', ';', ':')
    val nounPunct = nounRaw.removePrefix(noun)
    val rest = after.trim().removePrefix(nounRaw).trim()
    val answer = d.optString("answer")
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var chosen by remember { mutableStateOf<String?>(null) } // before | after
    var f by remember { mutableStateOf<Double?>(null) }
    fun sentence(adj: String, p: String?): String = when {
        pos == null -> "$before $adj$after".replace(" .", ".")
        p == "before" -> "$before $adj $noun$nounPunct $rest"
        else -> "$before $noun $adj$nounPunct $rest"
    }.replace(Regex("\\s+"), " ").trim()
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Muted(if (pos != null) "Sıfatı doğru yere ve doğru hâliyle yaz · (${d.optString("base")})" else "Sıfatı doğru hâliyle yaz · (${d.optString("base")})", 12)
            val fill = if (f != null) answer else input.text.ifBlank { "…" }
            Text(if (pos == null) sentence("［$fill］", null) else sentence("［$fill］", if (f != null) pos else chosen ?: "before"),
                color = C.text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            d.optString("de").takeIf { it.isNotBlank() && !imeOpen() }?.let { Muted("🇩🇪 $it", 13) }
        }
        if (pos != null) {
            Muted("Sıfat nereye gelir?", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((p, label) in listOf("before" to "▢ $noun", "after" to "$noun ▢")) {
                    val on = chosen == p
                    val col = when { f == null -> if (on) C.accent.copy(alpha = 0.35f) else C.surface2; p == pos -> C.good.copy(alpha = 0.35f); on -> C.bad.copy(alpha = 0.35f); else -> C.surface2 }
                    Box(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(col).border(1.dp, if (on) C.accent else C.line, RoundedCornerShape(12.dp))
                        .clickable(enabled = f == null) { chosen = p }.padding(12.dp), contentAlignment = Alignment.Center) {
                        Text(label, color = C.text, fontSize = 17.sp)
                    }
                }
            }
        }
        f?.let { Verdict(it, q.points, sentence(answer, pos)) }
        OutlinedTextField(input, { if (f == null) input = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            label = { Text("${d.optString("base")} →") })
        if (f == null) CharRow(true, input) { input = it }
    }, actions = {
        Actions(f != null, input.text.isNotBlank() && (pos == null || chosen != null), onCheck = {
            val form = wordScore(input.text, listOf(answer))
            f = if (pos == null) form else (if (chosen == pos) 0.5 else 0.0) + form * 0.5
            if (Speak.on) tts.say(sentence(answer, pos), Lang.locale)
        }, onNext = { onResult(VAns(q, (f ?: 0.0) >= 0.999, (chosen?.let { "$it: " } ?: "") + input.text, f)) })
    })
}

/** 🧩 Cümle kur: parçaları sırala; fazladan (yanıltıcı) parçalar kullanılmaz */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OrderQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val tts = rememberTts()
    val chunks = remember { d.optJSONArray("chunks").list() + d.optJSONArray("extra").list() }
    val answer = d.optString("answer").ifBlank { d.optJSONArray("chunks").list().joinToString(" ") }
    val pool = remember { mutableStateListOf<Int>().apply { addAll(chunks.indices.shuffled()) } }
    val placed = remember { mutableStateListOf<Int>() }
    var f by remember { mutableStateOf<Double?>(null) }
    val built = placed.joinToString(" ") { chunks[it] }
    QLayout(body = {
        QuestionBox(flag(false), d.optString("de"), "${Lang.name} cümleyi kur (fazla parçalar var)", false, tts)
        Box(Modifier.fillMaxWidth().heightIn(min = 64.dp).clip(RoundedCornerShape(14.dp)).background(C.surface2)
            .border(2.dp, f?.let { scoreColor(it) } ?: C.line, RoundedCornerShape(14.dp)).padding(8.dp)) {
            if (placed.isEmpty()) Muted("Aşağıdaki parçalara sırayla dokun", 13)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (k in placed.toList()) QChip(chunks[k], C.accent.copy(alpha = 0.3f), f == null) { placed.remove(k); pool.add(k) }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (k in pool.toList()) QChip(chunks[k], C.surface2, f == null) { pool.remove(k); placed.add(k) }
        }
        f?.let { Verdict(it, q.points, answer) }
    }, actions = {
        Actions(f != null, placed.isNotEmpty(), onCheck = {
            f = if (Vocab.sameSentence(built, answer)) 1.0 else 0.0
            if (Speak.on) tts.say(answer, Lang.locale)
        }, onNext = { onResult(VAns(q, f == 1.0, built, f)) })
    })
}

/** 📖 Okuma: metin + soruları (kim? / doğru-yanlış / seçmeli / kısa cevap) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReadingQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val tts = rememberTts()
    val qs = remember { d.optJSONArray("questions")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty() }
    val picks = remember { mutableStateMapOf<Int, Set<Int>>() }   // who / choice / tf (0 = vrai, 1 = faux)
    val texts = remember { mutableStateMapOf<Int, String>() }     // short
    var res by remember { mutableStateOf<List<Double>?>(null) }
    var showText by remember { mutableStateOf(true) }
    fun answered(k: Int, x: JSONObject) = if (x.optString("type") == "short") texts[k].orEmpty().isNotBlank() else picks[k].orEmpty().isNotEmpty()
    fun grade(k: Int, x: JSONObject): Double = when (x.optString("type")) {
        "tf" -> if (picks[k] == setOf(if (x.optBoolean("answer")) 0 else 1)) 1.0 else 0.0
        "choice" -> if (picks[k] == setOf(x.optInt("answer"))) 1.0 else 0.0
        "who" -> {
            val right = x.optJSONArray("answer")?.let { a -> (0 until a.length()).map { a.optInt(it) }.toSet() } ?: setOf(x.optInt("answer"))
            if (picks[k] == right) 1.0 else 0.0
        }
        else -> {
            val kw = x.optJSONArray("keywords").list().map { Vocab.noAccent(it.lowercase()) }
            val t = Vocab.noAccent(texts[k].orEmpty().lowercase())
            if (kw.isEmpty()) 0.0 else kw.count { it in t }.toDouble() / kw.size
        }
    }
    fun rightText(x: JSONObject): String = when (x.optString("type")) {
        "tf" -> if (x.optBoolean("answer")) "Vrai" else "Faux"
        "choice" -> x.optJSONArray("options").list().getOrElse(x.optInt("answer")) { "" }
        "who" -> { val o = x.optJSONArray("options").list(); val a = x.optJSONArray("answer"); if (a == null) o.getOrElse(x.optInt("answer")) { "" } else (0 until a.length()).joinToString(", ") { o.getOrElse(a.optInt(it)) { "" } } }
        else -> x.optString("answer")
    }
    val f = res?.average()
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("📖 " + d.optString("title"), color = C.text, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Text("🔊", fontSize = 18.sp, modifier = Modifier.clip(RoundedCornerShape(20.dp)).clickable { tts.say(d.optString("text"), Lang.locale) }.padding(6.dp))
                Text(if (showText) "▲" else "▼", color = C.muted, modifier = Modifier.clip(RoundedCornerShape(20.dp)).clickable { showText = !showText }.padding(6.dp))
            }
            if (showText) Text(d.optString("text"), color = C.text, fontSize = 16.sp, lineHeight = 23.sp)
        }
        f?.let { Verdict(it, q.points, null) }
        qs.forEachIndexed { k, x ->
            val r = res?.get(k)
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).border(1.dp, r?.let { scoreColor(it) } ?: C.line, RoundedCornerShape(12.dp)).padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val type = x.optString("type")
                Text("${k + 1}. " + (if (type == "who") "Qui? " else "") + x.optString("q"), color = C.text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                when (type) {
                    "short" -> OutlinedTextField(texts[k].orEmpty(), { if (res == null) texts[k] = it }, modifier = Modifier.fillMaxWidth(),
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences), label = { Text("Réponse") })
                    else -> {
                        val opts = if (type == "tf") listOf("Vrai", "Faux") else x.optJSONArray("options").list()
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            opts.forEachIndexed { j, o ->
                                val on = j in picks[k].orEmpty()
                                QChip(o, if (on) C.accent.copy(alpha = 0.35f) else C.surface2, res == null) {
                                    picks[k] = if (type == "who") (if (on) picks[k].orEmpty() - j else picks[k].orEmpty() + j) else setOf(j)
                                }
                            }
                        }
                    }
                }
                if (r != null && r < 0.999) Text("→ " + rightText(x), color = C.warn, fontSize = 14.sp)
            }
        }
        if (qs.any { it.optString("type") == "who" } && res == null) Muted("“Qui?” sorularında birden fazla kişi seçilebilir.", 12)
    }, actions = {
        Actions(res != null, qs.indices.all { answered(it, qs[it]) }, onCheck = {
            res = qs.mapIndexed { k, x -> grade(k, x) }; showText = false
        }, onNext = {
            val given = qs.indices.joinToString(" | ") { k -> texts[k] ?: picks[k].orEmpty().joinToString(",") }
            onResult(VAns(q, (f ?: 0.0) >= 0.999, given, f))
        })
    })
}

/** ✍️ Yazma: ipuçları + otomatik kontrol listesi; asıl puanı ebeveyn verir */
@Composable
private fun WritingQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val checks = remember { d.optJSONArray("checks")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty() }
    val minWords = d.optInt("min_words", 15)
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var sent by remember { mutableStateOf(false) }
    val words = input.text.trim().split(Regex("\\s+")).count { it.any(Char::isLetter) }
    val met = checks.map { c -> runCatching { Regex(c.optString("re"), RegexOption.IGNORE_CASE).containsMatchIn(input.text) }.getOrDefault(false) }
    val auto = (if (checks.isEmpty()) 0.8 else 0.8 * met.count { it } / checks.size) + 0.2 * minOf(1.0, words.toDouble() / minWords.coerceAtLeast(1))
    QLayout(body = {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Muted("✍️ Yazma görevi · ebeveynin puanlar", 12)
            Text(d.optString("prompt"), color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            if (!imeOpen()) d.optJSONArray("hints").list().takeIf { it.isNotEmpty() }?.let { Muted("İpuçları: " + it.joinToString(" · "), 13) }
        }
        OutlinedTextField(input, { if (!sent) input = it }, modifier = Modifier.fillMaxWidth().heightIn(min = 150.dp),
            label = { Text("${Lang.flag} Metnin") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        CharRow(true, input) { if (!sent) input = it }
        Text("$words / $minWords kelime", color = if (words >= minWords) C.good else C.muted, fontSize = 13.sp)
        checks.forEachIndexed { k, c ->
            Text((if (met[k]) "✅ " else "⬜ ") + c.optString("label"), color = if (met[k]) C.good else C.text, fontSize = 14.sp)
        }
        if (sent) Text("Gönderildi. Ön puan %${(auto * 100).toInt()} · son puanı ebeveynin verecek.", color = C.warn, fontSize = 14.sp)
    }, actions = {
        if (!sent) BigButton("Teslim et", enabled = words >= 3) { sent = true }
        else BigButton("Devam ›") { onResult(VAns(q, false, input.text, auto)) }
    })
}

/** Yanlışlar listesi için: soru → doğru cevap */
fun schoolText(q: VQ): Pair<String, String> {
    val d = q.data ?: return "" to ""
    return when (q.method) {
        "conj" -> d.optString("sentence") + " (${d.optString("verb")})" to d.optString("answer")
        "adjtable" -> d.optString("base") to d.optJSONArray("forms").list().joinToString(" · ")
        "adjagree" -> "${d.optString("before")} ___ ${d.optString("after")} (${d.optString("base")})" to d.optString("answer")
        "order" -> d.optString("de") to d.optString("answer")
        "reading" -> "📖 " + d.optString("title") to "okuma soruları"
        "writing" -> "✍️ " + d.optString("prompt").take(60) to "ebeveyn puanlayacak"
        else -> "" to ""
    }
}
