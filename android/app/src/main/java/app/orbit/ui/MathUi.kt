package app.orbit.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.widget.Toast
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import android.util.Base64
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.gestures.transformable
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.MDeck
import app.orbit.data.MathEval
import app.orbit.data.MathItems
import app.orbit.data.VAns
import app.orbit.data.VQ
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** Matematik soru türleri */
val MATH_METHODS = setOf("num", "term", "mc", "multi", "error", "open")

fun mathMethodName(m: String) = when (m) {
    "num" -> "🔢 Hesapla"; "term" -> "✏️ Terim"; "mc" -> "✅ Seçmeli"; "multi" -> "☑️ Birden fazla"
    "error" -> "🔍 Hatayı bul"; "open" -> "📝 Çözüm yolu"; else -> m
}

private fun JSONArray?.strs(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }

// ---------------- Matematik yazımı ----------------
// 3/4 kesir · {..}/{..} grup kesir · x^2 üs · [6>2] üstü çizili (sadeleştirme) · 3/4@3 genişletme etiketi · ‹·3› renkli çarpan
private sealed class MN {
    data class T(val s: String) : MN()
    data class Fr(val n: List<MN>, val d: List<MN>, val tag: String? = null) : MN()
    data class Sup(val e: List<MN>) : MN()
    data class Strike(val old: String, val new: String) : MN()
    data class Acc(val e: List<MN>) : MN()
}

private class MParser(val s: String) {
    var i = 0
    fun parse(stop: Char? = null): List<MN> {
        val out = ArrayList<MN>(); val buf = StringBuilder()
        fun flush() { if (buf.isNotEmpty()) { out.add(MN.T(buf.toString())); buf.clear() } }
        fun frac(num: List<MN>) { i++; val den = operand(); out.add(MN.Fr(num, den, tag())) }
        while (i < s.length) {
            val c = s[i]
            if (stop != null && c == stop) { i++; break }
            when {
                c == '{' -> { i++; flush(); val g = parse('}'); if (peekSlash()) frac(g) else out.addAll(g) }
                c == '[' && s.indexOf(']', i) > i -> { flush(); val st = strike(); if (peekSlash() && nextIsOperand()) frac(listOf(st)) else out.add(st) }
                c == '‹' -> { i++; flush(); out.add(MN.Acc(parse('›'))) }
                c == '^' -> { i++; flush(); out.add(MN.Sup(supOperand())) }
                c.isDigit() || c.isLetter() -> {
                    val st = i
                    while (i < s.length && (s[i].isLetterOrDigit() || (s[i] == ',' && i + 1 < s.length && s[i + 1].isDigit()))) i++
                    val tok = s.substring(st, i)
                    if (peekSlash() && isFracSide(tok) && nextIsOperand()) {
                        flush()
                        // "3x/7" → 3 x/7 değil, bütün halinde kesir
                        frac(listOf(MN.T(tok)))
                    } else buf.append(tok)
                }
                else -> { buf.append(c); i++ }
            }
        }
        flush(); return out
    }
    private fun strike(): MN {
        val close = s.indexOf(']', i); val body = s.substring(i + 1, close); i = close + 1
        val k = body.indexOf('>')
        return if (k < 0) MN.Strike(body, "") else MN.Strike(body.substring(0, k), body.substring(k + 1))
    }
    private fun tag(): String? {
        if (i < s.length && s[i] == '@') {
            val st = ++i
            while (i < s.length && (s[i].isLetterOrDigit() || s[i] == ',')) i++
            return s.substring(st, i)
        }
        return null
    }
    private fun peekSlash() = i < s.length && s[i] == '/'
    private fun nextIsOperand() = i + 1 < s.length && (s[i + 1].isLetterOrDigit() || s[i + 1] == '{' || s[i + 1] == '[')
    private fun isFracSide(t: String) = t.any { it.isDigit() } || t.length == 1
    private fun operand(): List<MN> {
        if (i < s.length && s[i] == '{') { i++; return parse('}') }
        if (i < s.length && s[i] == '[') return listOf(strike())
        val st = i
        while (i < s.length && (s[i].isLetterOrDigit() || (s[i] == ',' && i + 1 < s.length && s[i + 1].isDigit()))) i++
        return listOf(MN.T(s.substring(st, i)))
    }
    private fun supOperand(): List<MN> {
        if (i < s.length && (s[i] == '(' || s[i] == '{')) {
            val close = if (s[i] == '(') ')' else '}'
            i++; return parse(close)
        }
        val st = i
        if (i < s.length && s[i] == '-') i++
        while (i < s.length && s[i].isLetterOrDigit()) i++
        return listOf(MN.T(s.substring(st, i)))
    }
}

private fun pretty(s: String) = s.replace("*", "·").replace(" - ", " − ").replace("(-", "(−").let { if (it.startsWith("-")) "−" + it.drop(1) else it }
private fun prettyOp(s: String) = pretty(s).replace("·", " · ").replace(":", " : ").replace("  ", " ")

private val StrikeRed = Color(0xFFE5484D)
private fun hasStrike(ns: List<MN>): Boolean = ns.any { it is MN.Strike || (it is MN.Acc && hasStrike(it.e)) }

@Composable
private fun MNodes(nodes: List<MN>, size: TextUnit, color: Color, bold: Boolean, inDen: Boolean = false, inFr: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        for (n in nodes) when (n) {
            is MN.T -> Text(pretty(n.s), fontSize = size, color = color, fontWeight = if (bold) FontWeight.SemiBold else null)
            is MN.Fr -> Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(horizontal = 2.dp).width(IntrinsicSize.Max)) {
                // Kesir çizgisi satırın ortasında kalsın: bir tarafa eklenen küçük yazı (kısaltma sonucu, genişletme etiketi) kadar öbür tarafa boşluk
                val small = size * 0.8f * 0.6f
                val upN = hasStrike(n.n); val downD = hasStrike(n.d)
                if (downD && !upN) Text(" ", fontSize = small)
                if (n.tag != null) Text(" ", fontSize = size * 0.55f)
                MNodes(n.n, size * 0.8f, color, bold, false, inFr = true)
                Box(Modifier.fillMaxWidth().widthIn(min = 12.dp).height(1.5.dp).background(color))
                MNodes(n.d, size * 0.8f, color, bold, true, inFr = true)
                n.tag?.let { Text("($it)", fontSize = size * 0.55f, color = C.accent, fontWeight = FontWeight.ExtraBold) }
                if (upN && !downD) Text(" ", fontSize = small)
            }
            is MN.Sup -> Box(Modifier.padding(bottom = (size.value * 0.6f).dp)) { MNodes(n.e, size * 0.65f, color, bold) }
            is MN.Acc -> Row(verticalAlignment = Alignment.CenterVertically) {
                for (e in n.e) if (e is MN.T) Text(prettyOp(e.s), fontSize = size, color = C.accent, fontWeight = FontWeight.ExtraBold)
                else MNodes(listOf(e), size, C.accent, true, inDen)
            }
            is MN.Strike -> {
                val small = size * 0.6f
                Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(horizontal = 1.dp)) {
                    if (!inDen) Text(n.new.ifEmpty { " " }, fontSize = small, color = StrikeRed, fontWeight = FontWeight.ExtraBold)
                    Box(contentAlignment = Alignment.Center) {
                        Text(pretty(n.old), fontSize = size, color = color, fontWeight = if (bold) FontWeight.SemiBold else null,
                            modifier = Modifier.drawWithContent {
                                drawContent()
                                drawLine(StrikeRed, androidx.compose.ui.geometry.Offset(0f, this.size.height * 0.85f),
                                    androidx.compose.ui.geometry.Offset(this.size.width, this.size.height * 0.15f), strokeWidth = 2.dp.toPx())
                            })
                    }
                    if (inDen) Text(n.new.ifEmpty { " " }, fontSize = small, color = StrikeRed, fontWeight = FontWeight.ExtraBold)
                    // Kesir dışında (tek sayı): altta aynı yükseklikte boşluk, böylece sayı satırın ortasında kalır
                    else if (!inFr) Text(" ", fontSize = small)
                }
            }
        }
    }
}

/** Kesirleri üst üste, üsleri yukarıda gösterir; uzun metin kelime kelime satır kırar */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MathText(text: String, size: TextUnit = 18.sp, color: Color = C.text, bold: Boolean = false, center: Boolean = false) {
    val words = remember(text) { text.split(' ').filter { it.isNotEmpty() } }
    FlowRow(
        horizontalArrangement = if (center) Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally) else Arrangement.spacedBy(5.dp),
        verticalArrangement = Arrangement.Center, modifier = if (center) Modifier.fillMaxWidth() else Modifier,
    ) {
        // "3/7 + 6/7" gibi ifadelerde kelime grubu: operatörleri komşusuyla bir arada tut
        for (w in words) Box(Modifier.align(Alignment.CenterVertically)) { MNodes(MParser(w).parse(), size, color, bold) }
    }
}

/** Çözüm metni: her satır bir adım; "   | " ile ayrılan her not ayrı ↳ satırı; "Merke:" / "Definition:" kutuları */
@Composable
fun MathSolution(sol: String) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        sol.split("\n").filter { it.isNotBlank() }.forEach { raw ->
            val line = raw.trim()
            val box = when {
                line.startsWith("Merke:") -> "Merke" to line.removePrefix("Merke:").trim()
                line.startsWith("Definition:") -> "Definition" to line.removePrefix("Definition:").trim()
                else -> null
            }
            if (box != null) {
                val col = if (box.first == "Merke") C.good else C.accent
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(col.copy(alpha = 0.12f))
                    .border(1.dp, col.copy(alpha = 0.35f), RoundedCornerShape(14.dp)).padding(horizontal = 10.dp, vertical = 8.dp)) {
                    Text(if (box.first == "Merke") "📘 Merke" else "📗 Definition", color = col, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                    MathText(box.second, 13.sp)
                }
            } else {
                val parts = line.split("   | ")
                Column {
                    MathText(parts[0].trim(), 15.sp)
                    parts.drop(1).forEach { n -> Row(Modifier.padding(start = 6.dp, top = 2.dp)) {
                        Text("↳ ", color = C.muted, fontSize = 12.sp); MathText(n.trim(), 12.sp, color = C.muted)
                    } }
                }
            }
        }
    }
}

@Composable
internal fun Figure(data: JSONObject) {
    val src = data.optString("img").takeIf { NetImage.isImage(it) } ?: return
    val bmp = rememberImage(src) ?: return
    var zoom by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White).clickable { zoom = true }.padding(6.dp), contentAlignment = Alignment.Center) {
        Image(bmp, null, contentScale = ContentScale.Fit, filterQuality = androidx.compose.ui.graphics.FilterQuality.High, modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp))
        Text("🔍", fontSize = 14.sp, modifier = Modifier.align(Alignment.BottomEnd))
    }
    if (zoom) androidx.compose.ui.window.Dialog(onDismissRequest = { zoom = false },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)) {
        var scale by remember { mutableStateOf(1f) }
        var off by remember { mutableStateOf(androidx.compose.ui.geometry.Offset.Zero) }
        val st = androidx.compose.foundation.gestures.rememberTransformableState { z, pan, _ ->
            scale = (scale * z).coerceIn(1f, 6f); off = if (scale == 1f) androidx.compose.ui.geometry.Offset.Zero else off + pan
        }
        Box(Modifier.fillMaxWidth().fillMaxHeight().background(Color.White).clickable { zoom = false }, contentAlignment = Alignment.Center) {
            Image(bmp, null, contentScale = ContentScale.Fit, filterQuality = androidx.compose.ui.graphics.FilterQuality.High,
                modifier = Modifier.fillMaxWidth().padding(8.dp)
                    .graphicsLayer(scaleX = scale, scaleY = scale, translationX = off.x, translationY = off.y)
                    .transformable(st))
            Text("✕", color = Color.Black, fontSize = 22.sp, modifier = Modifier.align(Alignment.TopEnd).padding(16.dp))
        }
    }
}

/** Kitaptaki yeri: "S. 10 · Nr. 5c" (data.ref'ten; yoksa src) */
fun mathRefLabel(d: org.json.JSONObject): String {
    val r = d.optJSONObject("ref") ?: return d.optString("src")
    val nr = r.optString("nr"); val part = r.optString("part"); val sub = r.optString("sub")
    val p = when {
        part.isEmpty() -> ""
        part.all { it in "IVX" } -> " ($part)"
        else -> part
    }
    val s = if (sub.isNotEmpty()) " ($sub)" else ""
    val kind = r.optString("kind")
    return if (r.optString("book") == "LS7") {
        val k = when (kind) { "Nr" -> "Nr. "; else -> "$kind " }
        "S. ${r.optInt("page")} · " + (if (nr.isEmpty() && p.isEmpty()) kind else "$k$nr$p$s").trim()
    } else {
        r.optString("book") + " · " + (if (kind == "Aufgabe") "A$nr$p$s" else kind)
    }
}

@Composable
private fun RefChip(d: org.json.JSONObject) {
    val label = mathRefLabel(d)
    if (label.isBlank()) return
    Row(Modifier.clip(RoundedCornerShape(14.dp)).background(C.accent.copy(alpha = 0.15f)).padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.clip(RoundedCornerShape(50)).background(C.accent).padding(horizontal = 6.dp)) {
            Text("i", color = C.bg, fontSize = 11.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.width(6.dp))
        Text(label, color = C.text, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
    }
}

/** Gösterim işaretlerini düz metne çevirir (kopyalama için): {a}/{b} → (a)/(b), [6>2] → 6, ‹·3› → ·3, @3 kaldırılır */
fun mathPlain(s: String): String = s
    .replace(Regex("""\[([^>\]]+)>[^\]]*\]"""), "$1")
    .replace(Regex("""‹([^›]*)›"""), "$1")
    .replace(Regex("""@\d+"""), "")
    .replace(Regex("""\{([^{}]*)\}/\{([^{}]*)\}"""), "($1)/($2)")
    .replace(Regex("""\{([^{}]*)\}/"""), "($1)/")
    .replace(Regex("""/\{([^{}]*)\}"""), "/($1)")

/** Soru metni: yer, soru, ifade, şıklar (çözüm/cevap yok) */
fun mathQuestionText(d: JSONObject): String = buildString {
    mathRefLabel(d).takeIf { it.isNotBlank() }?.let { append("Mathematik Klasse 7 – ").append(it).append("\n\n") }
    d.optString("q").takeIf { it.isNotBlank() }?.let { append(mathPlain(it)).append("\n") }
    d.optString("expr").takeIf { it.isNotBlank() }?.let { append("\n").append(mathPlain(it)).append("\n") }
    d.optJSONArray("options")?.let { o ->
        append("\nAntwortmöglichkeiten:\n")
        for (k in 0 until o.length()) append("${'A' + k}) ").append(mathPlain(o.optString(k))).append("\n")
    }
    if (d.optString("img").startsWith("data:image")) append("\n(Abbildung siehe Bild)\n")
}.trim()

private fun mathQuestionImage(ctx: Context, d: JSONObject): android.net.Uri? = runCatching {
    val src = d.optString("img").takeIf { it.startsWith("data:image") } ?: return null
    val b = Base64.decode(src.substringAfter(","), Base64.DEFAULT)
    val bmp = BitmapFactory.decodeByteArray(b, 0, b.size) ?: return null
    val dir = java.io.File(ctx.cacheDir, "share").apply { mkdirs() }
    val f = java.io.File(dir, "aufgabe.png")
    f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    FileProvider.getUriForFile(ctx, "app.orbit.share", f)
}.getOrNull()

/** Soruyu panoya kopyalar (varsa fotoğrafla birlikte); share=true → paylaşım menüsü */
fun copyMathQuestion(ctx: Context, d: JSONObject, share: Boolean = false) {
    val text = mathQuestionText(d)
    val uri = mathQuestionImage(ctx, d)
    if (share) {
        val i = Intent(Intent.ACTION_SEND).apply {
            type = if (uri != null) "image/png" else "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            if (uri != null) { putExtra(Intent.EXTRA_STREAM, uri); clipData = ClipData.newRawUri("Aufgabe", uri) }
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        runCatching { ctx.startActivity(Intent.createChooser(i, "Soruyu paylaş").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        return
    }
    val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    val clip = if (uri != null) ClipData("Aufgabe", arrayOf("text/plain", "image/png"), ClipData.Item(text, null, uri))
               else ClipData.newPlainText("Aufgabe", text)
    cm.setPrimaryClip(clip)
    Toast.makeText(ctx, if (uri != null) "Soru ve fotoğraf kopyalandı" else "Soru kopyalandı", Toast.LENGTH_SHORT).show()
}

/** Soru kopyalama/paylaşma yalnızca serbest çalışmada (görev/sınav testlerinde kapalı) */
val LocalMathCopy = androidx.compose.runtime.staticCompositionLocalOf { false }

@Composable
private fun CopyChip(d: JSONObject) {
    if (!LocalMathCopy.current) return
    val ctx = LocalContext.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.clip(RoundedCornerShape(14.dp)).background(C.surface).clickable { copyMathQuestion(ctx, d) }.padding(horizontal = 8.dp, vertical = 4.dp)) {
            Text("📋 Kopyala", color = C.text, fontSize = 12.sp)
        }
        Spacer(Modifier.width(4.dp))
        Box(Modifier.clip(RoundedCornerShape(14.dp)).background(C.surface).clickable { copyMathQuestion(ctx, d, share = true) }.padding(horizontal = 8.dp, vertical = 4.dp)) {
            Text("↗", color = C.text, fontSize = 12.sp)
        }
    }
}

@Composable
private fun MathHead(q: VQ) {
    val d = q.data ?: return
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            RefChip(d)
            Spacer(Modifier.weight(1f))
            if (d.optString("tag") == "teste") Text("Teste dich!", color = C.accent, fontSize = 11.sp)
            CopyChip(d)
            Spacer(Modifier.width(36.dp))
        }
        MathText(d.optString("q"), 16.sp)
        d.optString("expr").takeIf { it.isNotBlank() }?.let { MathText(it, 24.sp, bold = true, center = true) }
        Figure(d)
    }
}

private fun scoreCol(f: Double) = when { f >= 0.999 -> C.good; f > 0 -> C.warn; else -> C.bad }

@Composable
private fun MathVerdict(f: Double, right: String?, sol: String?) {
    Text(when { f >= 0.999 -> "✓ Doğru!"; f > 0 -> "≈ Kısmen doğru"; else -> "✗ Yanlış" }, color = scoreCol(f), fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
    if (f < 0.999 && right != null) Row(verticalAlignment = Alignment.CenterVertically) { Text("Doğrusu: ", color = C.text, fontSize = 15.sp); MathText(right, 18.sp, bold = true) }
    sol?.takeIf { it.isNotBlank() }?.let { Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.surface2).padding(10.dp)) {
        Muted("Çözüm", 11)
        Spacer(Modifier.height(4.dp))
        MathSolution(it)
    } }
}

@Composable
private fun OptionBox(text: String, state: Int, enabled: Boolean, onClick: () -> Unit) {
    // state: 0 normal, 1 seçili, 2 doğru, 3 yanlış seçilmiş
    val bg = when (state) { 1 -> C.accent.copy(alpha = 0.3f); 2 -> C.good.copy(alpha = 0.3f); 3 -> C.bad.copy(alpha = 0.3f); else -> C.surface2 }
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(bg).border(1.dp, if (state == 1) C.accent else C.line, RoundedCornerShape(16.dp))
        .clickable(enabled = enabled, onClick = onClick).padding(horizontal = 12.dp, vertical = 12.dp)) {
        MathText(text, 18.sp)
    }
}

/** Matematik sorusu. mode: mc (num/term seçmeli) | write (yazarak) */
@Composable
fun MathQ(q: VQ, mode: String, onResult: (VAns) -> Unit) {
    val d = q.data ?: return
    val asMc = q.method == "mc" || ((q.method == "num" || q.method == "term") && mode != "write" && (d.optJSONArray("wrong")?.length() ?: 0) > 0)
    when {
        q.method == "multi" -> MultiQ(q, onResult)
        q.method == "error" -> ErrorQ(q, onResult)
        q.method == "open" -> OpenQ(q, onResult)
        asMc -> McQ(q, onResult)
        else -> WriteMathQ(q, onResult)
    }
}

@Composable
private fun McQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data!!
    val opts = remember(q.i) {
        // "also": aynı derecede doğru kabul edilen başka şıklar
        if (q.method == "mc") { val also = d.optJSONArray("also")?.let { x -> (0 until x.length()).map { x.optInt(it) }.toSet() } ?: emptySet()
            d.optJSONArray("options").strs().mapIndexed { k, s -> s to (k == d.optInt("answer") || k in also) }.shuffled() }
        else (listOf(d.optString("answer") to true) + d.optJSONArray("wrong").strs().take(3).map { it to false }).shuffled()
    }
    var pick by remember { mutableStateOf<Int?>(null) }
    var done by remember { mutableStateOf(false) }
    val ok = pick?.let { opts[it].second } == true
    QLayout(body = {
        MathHead(q)
        opts.forEachIndexed { k, (s, right) ->
            OptionBox(s, when { done && right -> 2; done && pick == k -> 3; pick == k -> 1; else -> 0 }, !done) { pick = k }
        }
        if (done) MathVerdict(if (ok) 1.0 else 0.0, opts.first { it.second }.first, d.optString("sol"))
    }, actions = {
        if (!done) BigButton("Kontrol et", enabled = pick != null) { done = true }
        else DevamButton() { onResult(VAns(q, ok, pick?.let { opts[it].first }, if (ok) 1.0 else 0.0)) }
    })
}

@Composable
private fun MultiQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data!!
    val opts = d.optJSONArray("options").strs()
    val right = d.optJSONArray("answer")?.let { a -> (0 until a.length()).map { a.optInt(it) }.toSet() } ?: emptySet()
    val sel = remember { mutableStateListOf<Int>() }
    var f by remember { mutableStateOf<Double?>(null) }
    QLayout(body = {
        MathHead(q)
        Muted("Birden fazla doğru olabilir.", 12)
        opts.forEachIndexed { k, s ->
            val st = when { f != null && k in right -> 2; f != null && k in sel -> 3; k in sel -> 1; else -> 0 }
            OptionBox((if (k in sel) "☑ " else "☐ ") + s, st, f == null) { if (k in sel) sel.remove(k) else sel.add(k) }
        }
        f?.let { MathVerdict(it, null, d.optString("sol")) }
    }, actions = {
        if (f == null) BigButton("Kontrol et", enabled = sel.isNotEmpty()) {
            // her doğru işaret +, her yanlış işaret − (0'ın altına inmez)
            val hit = sel.count { it in right }; val bad = sel.count { it !in right }
            f = ((hit - bad).toDouble() / right.size.coerceAtLeast(1)).coerceIn(0.0, 1.0)
        } else DevamButton() { onResult(VAns(q, (f ?: 0.0) >= 0.999, sel.sorted().joinToString(",") { opts[it] }, f)) }
    })
}

@Composable
private fun ErrorQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data!!
    val steps = d.optJSONArray("steps").strs()
    val answer = d.optInt("answer", -1)
    var pick by remember { mutableStateOf<Int?>(null) }
    var done by remember { mutableStateOf(false) }
    val ok = pick == answer
    QLayout(body = {
        MathHead(q)
        Muted("Hatalı satıra dokun:", 12)
        steps.forEachIndexed { k, s ->
            OptionBox(s, when { done && k == answer -> 2; done && pick == k -> 3; pick == k -> 1; else -> 0 }, !done) { pick = k }
        }
        OptionBox("Hata yok", when { done && answer == -1 -> 2; done && pick == -1 -> 3; pick == -1 -> 1; else -> 0 }, !done) { pick = -1 }
        if (done) MathVerdict(if (ok) 1.0 else 0.0, if (answer >= 0) "${answer + 1}. satır" else "Hata yok", d.optString("sol"))
    }, actions = {
        if (!done) BigButton("Kontrol et", enabled = pick != null) { done = true }
        else DevamButton() { onResult(VAns(q, ok, pick?.let { if (it < 0) "Hata yok" else steps.getOrNull(it) }, if (ok) 1.0 else 0.0)) }
    })
}

@Composable
private fun KeyRow(value: TextFieldValue, set: (TextFieldValue) -> Unit, term: Boolean) {
    androidx.compose.foundation.layout.Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        val keys = (if (term) listOf("x", "a", "y") else emptyList()) + listOf("/", "-", "+", ",", "·", "(", ")", "^2")
        for (k in keys) Box(Modifier.clip(RoundedCornerShape(8.dp)).background(C.surface2).clickable {
            val t = value.text; val a = value.selection.start.coerceIn(0, t.length); val b = value.selection.end.coerceIn(0, t.length)
            set(TextFieldValue(t.substring(0, a) + k + t.substring(b), TextRange(a + k.length)))
        }.padding(horizontal = 12.dp, vertical = 7.dp)) { Text(k, color = C.text, fontSize = 17.sp) }
    }
}

@Composable
private fun WriteMathQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data!!
    val term = q.method == "term"
    val answer = d.optString("answer")
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var f by remember { mutableStateOf<Double?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    fun check(giveUp: Boolean) {
        if (giveUp) { f = 0.0; return }
        val g = input.text
        f = if (term) {
            val factor = d.optString("factor").takeIf { it.isNotBlank() }
            when {
                !MathEval.sameTerm(g, answer) -> 0.0
                factor != null && !MathEval.factored(g, factor) -> { note = "Eşdeğer ama istenen biçimde değil: $factor · ( … ) şeklinde ayır"; 0.5 }
                else -> 1.0
            }
        } else if (MathEval.sameNumber(g, answer)) 1.0 else 0.0
    }
    QLayout(body = {
        MathHead(q)
        if (input.text.isNotBlank()) Row(verticalAlignment = Alignment.CenterVertically) { Muted("Cevabın: ", 13); MathText(input.text, 18.sp) }
        f?.let { MathVerdict(it, answer, d.optString("sol")) }
        note?.let { Text(it, color = C.warn, fontSize = 13.sp) }
        OutlinedTextField(input, { if (f == null) input = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            label = { Text(if (term) "Terim (ör. 3x + 2)" else "Sonuç (ör. 3/4 ya da 0,75)" + (d.optString("unit").takeIf { it.isNotBlank() }?.let { " · $it" } ?: "")) },
            keyboardOptions = KeyboardOptions(keyboardType = if (term) KeyboardType.Text else KeyboardType.Text, capitalization = KeyboardCapitalization.None))
        if (f == null) KeyRow(input, { input = it }, term)
    }, actions = {
        if (f == null) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { check(true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum", color = C.text) }
            BigButton("Kontrol et", enabled = input.text.isNotBlank(), modifier = Modifier.weight(1f)) { check(false) }
        } else DevamButton() { onResult(VAns(q, (f ?: 0.0) >= 0.999, input.text, f)) }
    })
}

@Composable
private fun OpenQ(q: VQ, onResult: (VAns) -> Unit) {
    val d = q.data!!
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var sent by remember { mutableStateOf(false) }
    QLayout(body = {
        MathHead(q)
        OutlinedTextField(input, { if (!sent) input = it }, modifier = Modifier.fillMaxWidth().heightIn(min = 130.dp),
            label = { Text("Çözüm yolun / gerekçen") }, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (!sent) KeyRow(input, { input = it }, true)
        if (sent) Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.surface2).padding(10.dp)) {
            Muted("Örnek çözüm", 11); MathText(d.optString("answer"), 15.sp)
            Muted("Testte bu soruyu ebeveynin puanlar.", 11)
        }
    }, actions = {
        if (!sent) BigButton("Teslim et", enabled = input.text.isNotBlank()) { sent = true }
        else DevamButton() { onResult(VAns(q, false, input.text, 0.0)) }
    })
}

fun mathText(q: VQ): Pair<String, String> {
    val d = q.data ?: return "" to ""
    val qq = d.optString("expr").ifBlank { d.optString("q").take(70) }
    val a = when (q.method) {
        "mc" -> d.optJSONArray("options").strs().getOrElse(d.optInt("answer")) { "" }
        "multi" -> d.optJSONArray("answer")?.let { a -> val o = d.optJSONArray("options").strs(); (0 until a.length()).joinToString(", ") { o.getOrElse(a.optInt(it)) { "" } } } ?: ""
        "error" -> d.optInt("answer", -1).let { if (it < 0) "Hata yok" else "${it + 1}. satır" }
        else -> d.optString("answer")
    }
    return qq to a
}

// ---------------- Matematik ana ekranı (telefon) ----------------
@Composable
fun MathScreen(onBack: () -> Unit, onStart: (VRun) -> Unit, onPath: () -> Unit = {}) {
    val scope = rememberCoroutineScope()
    val decks by MathItems.state.collectAsState()
    var note by remember { mutableStateOf<String?>(null) }
    var open by remember { mutableStateOf<MDeck?>(null) }
    val picked = remember { mutableStateListOf<String>() }
    var mode by remember { mutableStateOf(MathPrefs.mathMode()) }
    LaunchedEffect(Unit) { MathItems.cached(); note = withContext(Dispatchers.IO) { MathItems.load() } }
    val ds = decks?.map { d -> d.copy(items = d.items.filter { it.type !in LEARN_METHODS }) }
    if (open == null) {
        LxHero("math", "Matematik", ds?.firstOrNull { !it.book.isNullOrBlank() }?.book, ds?.let { "⭐ ${it.sumOf { d -> d.stars }} / ${it.size * 3}" }) { LxNav.toLessons() }
        LxTabs(listOf("Öğrenme yolu", "Konular"), 1) { if (it == 0) onPath() }
    } else Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = { open = null }) { Text("‹ Geri") }
        Title(open?.name ?: "Matematik")
    }
    if (ds == null) { Muted(note ?: "Yükleniyor…"); return }
    if (ds.isEmpty()) { Card { Column(Modifier.padding(16.dp)) { Muted("Henüz matematik konusu yok.") } }; return }
    Card {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Cevap şekli", color = C.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
            for ((k, l) in listOf("mc" to "✅ Seçmeli", "write" to "✏️ Yazarak")) {
                Box(Modifier.padding(start = 6.dp).clip(RoundedCornerShape(20.dp)).background(if (mode == k) C.accent else C.surface2)
                    .clickable { mode = k; MathPrefs.setMathMode(k) }.padding(horizontal = 12.dp, vertical = 7.dp)) { Text(l, color = if (mode == k) Color.White else C.text, fontSize = 13.sp) }
            }
        }
    }
    fun run(items: List<app.orbit.data.MItem>, title: String, deckIds: List<String>) {
        if (items.isEmpty()) return
        onStart(VRun(items.mapIndexed { k, it -> MathItems.q(it, k) }, "math", "math", deckIds, title, mode = mode,
            regen = { items.shuffled().mapIndexed { k, it -> MathItems.q(it, k) } }))
    }
    val o = open
    if (o != null) {
        Card {
            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Muted("${o.items.size} soru · ${o.done} çözüldü · ${o.right} doğru", 13)
                BigButton("▶ Tüm sorular (${o.items.size})") { run(o.items, o.name, listOf(o.id)) }
                if (o.items.size > 5) CountPicker(o.items.size) { k -> run(o.items.shuffled().take(k), o.name, listOf(o.id)) }
                val wrong = o.items.filter { it.last == false }
                if (wrong.isNotEmpty()) BigButton("↻ Yanlış yaptıklarım (${wrong.size})", C.warn) { run(wrong, o.name + " · yanlışlar", listOf(o.id)) }
                val fresh = o.items.filter { it.last == null }
                if (fresh.isNotEmpty() && fresh.size < o.items.size) BigButton("✨ Henüz çözmediklerim (${fresh.size})", C.surface2) { run(fresh, o.name + " · yeni", listOf(o.id)) }
                val teste = o.items.filter { it.data.optString("tag") == "teste" || it.data.optString("tag") == "test" }
                if (teste.isNotEmpty()) BigButton("📝 Teste dich! soruları (${teste.size})", C.surface2) { run(teste, o.name + " · Teste dich", listOf(o.id)) }
            }
        }
        return
    }
    if (picked.isNotEmpty()) Card {
        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val sel = ds.filter { it.id in picked }
            val all = sel.flatMap { it.items }
            Muted("${sel.size} konu seçili · ${all.size} soru", 13)
            BigButton("▶ Hepsi (${all.size})") { run(all.shuffled(), "Karışık test", picked.toList()) }
            if (all.size > 5) CountPicker(all.size) { k -> run(all.shuffled().take(k), "Karışık test", picked.toList()) }
            TextButton(onClick = { picked.clear() }) { Text("Seçimi temizle") }
        }
    }
    for ((unit, list) in ds.groupBy { it.unit }) {
        Text(romanUnit(unit) + " · " + (list.first().book ?: ""), color = C.muted, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        for (d in list) Card(Modifier.clickable { open = d }) {
            Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(d.name, color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
                    val pct = if (d.done == 0) null else d.right * 100 / d.done
                    Muted("${d.items.size} soru · ${d.done} çözüldü" + (pct?.let { " · %$it doğru" } ?: ""), 12)
                }
                val on = d.id in picked
                Box(Modifier.clip(RoundedCornerShape(14.dp)).background(if (on) C.accent else C.surface2).clickable { if (on) picked.remove(d.id) else picked.add(d.id) }
                    .padding(horizontal = 10.dp, vertical = 6.dp)) { Text(if (on) "✓" else "+", color = if (on) Color.White else C.text, fontSize = 15.sp) }
            }
        }
    }
    Muted("Konuya dokun: tüm soruları ya da yanlışlarını çöz. + ile birden fazla konuyu seçip karışık test yap. Kendi çalışman süre kazandırmaz.", 12)
}

private fun romanUnit(u: Int) = listOf("", "I", "II", "III", "IV", "V", "VI", "VII", "VIII").getOrElse(u) { u.toString() }

private object MathPrefs {
    fun mathMode(): String = app.orbit.data.Store.prefs().getString("mathMode", "mc") ?: "mc"
    fun setMathMode(m: String) = app.orbit.data.Store.prefs().edit().putString("mathMode", m).apply()
    fun count(): Int = app.orbit.data.Store.prefs().getInt("mathCount", 15)
    fun setCount(n: Int) = app.orbit.data.Store.prefs().edit().putInt("mathCount", n).apply()
}

/** Soru sayısı seçici: −/+ , elle yazma ve hızlı seçimler; "Başla" ile seçilen sayıda rastgele soru */
@Composable
private fun CountPicker(max: Int, onStart: (Int) -> Unit) {
    var n by remember(max) { mutableStateOf(MathPrefs.count().coerceIn(1, max.coerceAtLeast(1))) }
    var txt by remember(max) { mutableStateOf(n.toString()) }
    fun set(v: Int) { n = v.coerceIn(1, max.coerceAtLeast(1)); txt = n.toString() }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Muted("Kaç soru? (en fazla $max)", 13)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BigButton("−", C.surface2, modifier = Modifier.width(52.dp)) { set(n - 1) }
            OutlinedTextField(value = txt, onValueChange = { v ->
                    val d = v.filter { it.isDigit() }.take(3); txt = d
                    d.toIntOrNull()?.let { n = it.coerceIn(1, max.coerceAtLeast(1)) }
                }, singleLine = true, modifier = Modifier.width(90.dp),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                textStyle = androidx.compose.ui.text.TextStyle(fontSize = 20.sp, textAlign = TextAlign.Center, color = C.text))
            BigButton("+", C.surface2, modifier = Modifier.width(52.dp)) { set(n + 1) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (v in listOf(10, 15, 20, 30).filter { it < max }) {
                Box(Modifier.clip(RoundedCornerShape(14.dp)).background(if (n == v) C.accent else C.surface2).clickable { set(v) }
                    .padding(horizontal = 12.dp, vertical = 6.dp)) { Text("$v", color = if (n == v) Color.White else C.text, fontSize = 14.sp) }
            }
        }
        BigButton("🎲 $n soru ile başla") { MathPrefs.setCount(n); onStart(n) }
    }
}
