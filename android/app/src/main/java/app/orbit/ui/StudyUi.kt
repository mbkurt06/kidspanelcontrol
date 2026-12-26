package app.orbit.ui

import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import app.orbit.data.Lang
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.VAns
import app.orbit.data.VCard
import app.orbit.data.VDeck
import app.orbit.data.VQ
import app.orbit.data.VState
import app.orbit.data.VTest
import app.orbit.data.Vocab
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.Locale

/** Çalışma yöntemleri */
val STUDY_METHODS = listOf(
    Triple("flip", "🃏 Kart çevir", "Çevir, biliyor musun?"),
    Triple("write", "✍️ Kelime yaz", "Karşılığını yaz"),
    Triple("quiz", "✅ Seçmeli test", "4 seçenekten doğrusu"),
    Triple("match", "🔗 Eşleştir", "5 çifti eşleştir"),
    Triple("build", "🧩 Cümle kur", "Kelimeleri sırala"),
    Triple("sentence", "📝 Cümle çevir", "Cümlenin tamamını yaz"),
)
fun methodName(m: String) = STUDY_METHODS.firstOrNull { it.first == m }?.second ?: when (m) { "test" -> "📝 Test"; else -> m }
fun isSentenceMethod(m: String) = m == "build" || m == "sentence"

/**
 * Bir çalışma: sorular, kendi çalışması mı (süre kazandırmaz) yoksa görev testi mi.
 * regen: "Testi baştan yap (yeni sorular)" için yeni soru üretir.
 */
/** Puanlanmayan adımlar: yeni kelime tanıtımı, bilgi kartı, adım adım örnek */
val NO_SCORE = setOf("intro", "lern", "adim", "ex")

data class VRun(
    val items: List<VQ>, val method: String, val dir: String, val deckIds: List<String>,
    val title: String, val test: VTest? = null, val regen: (() -> List<VQ>)? = null, val id: Long = System.nanoTime(),
    /** self | selftest | learn */
    val source: String = "self",
    /** matematik: mc (seçmeli) | write (yazarak) */
    val mode: String = "mc",
    /** görev/sınav kaynaklı (test bitince "Yanlışlar" dahil) → soru kopyalama kapalı */
    val assigned: Boolean = false,
    /** oturumun dersi (bio, geo, …); boşsa kelime dili ya da matematik */
    val subject: String? = null,
)

@Composable
fun RunSession(s: VState, run: VRun, onExit: () -> Unit, onRun: (VRun) -> Unit) {
    val scope = rememberCoroutineScope()
    val selfStudy = run.test == null
    // Yarım kalan test: önceki cevaplar geri yüklenir, kalan sorulardan devam edilir
    val answers = remember {
        mutableStateMapOf<Int, VAns>().apply {
            val p = run.test?.progress ?: return@apply
            for (k in 0 until p.length()) {
                val o = p.optJSONObject(k) ?: continue
                val q = run.items.firstOrNull { it.i == o.optInt("i", -1) } ?: continue
                put(q.i, VAns(q, o.optBoolean("correct"), o.optString("given").takeIf { !o.isNull("given") && it.isNotEmpty() },
                    if (o.has("score")) o.optDouble("score") else null, if (o.has("sec")) o.optInt("sec") else null))
            }
        }
    }
    val queue = remember { mutableStateListOf<VQ>().apply { addAll(run.items.filter { it.i !in answers }) } }
    val total = remember { run.items.count { it.method !in NO_SCORE } }
    val started = remember { System.currentTimeMillis() }
    var finished by remember { mutableStateOf(false) }
    // Görev testinde süre: çıkış / arka plan / güncelleme arasında birikir (telefonda saklanır), yalnız ekran açıkken sayılır
    val tkey = run.test?.let { "tsec_${it.testRunId}" }
    val commitMode = remember { BooleanArray(1) }
    val seg = remember { longArrayOf(System.currentTimeMillis()) }
    fun bank(): Int {
        if (tkey == null || finished || seg[0] == 0L) return 0
        val now = System.currentTimeMillis()
        // tek seferde en fazla 15 dk sayılır (ekran açık unutulursa)
        val add = ((now - seg[0]) / 1000).coerceIn(0, 15 * 60).toInt()
        val p = app.orbit.data.Store.prefs()
        p.edit().putInt(tkey, p.getInt(tkey, 0) + add).apply()
        seg[0] = now
        return add
    }
    var summary by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(Unit) { Speak.on = Speak.pref() }
    val deadline = run.test?.deadline
    var left by remember { mutableStateOf(deadline?.let { it - System.currentTimeMillis() }) }

    fun finish() {
        if (finished) return
        bank()
        finished = true
        val list = run.items.mapNotNull { answers[it.i] }.filter { it.q.method !in NO_SCORE }
        val secs = if (tkey != null) app.orbit.data.Store.prefs().getInt(tkey, 0) else ((System.currentTimeMillis() - started) / 1000).toInt()
        scope.launch {
            summary = withContext(Dispatchers.IO) {
                if (run.test != null) Vocab.finishTest(run.test, secs, list)
                else Vocab.finishStudy(started, secs, run.method, run.dir, run.deckIds, list, run.source, run.subject ?: if (run.method.startsWith("math")) null else Lang.code.value)
            } ?: JSONObject().put("offline", true)
        }
    }

    fun record(res: List<VAns>) {
        // "Devam ›" göründüğünde: cevabı hemen kaydet, sonraki soruya geçme (yalnız görev testinde)
        if (commitMode[0] && run.test == null) return
        // her soruya harcanan süre: son cevaptan bu cevaba kadar (eşleştirmede gruba bölünür)
        val spent = bank()
        val fresh = res.filter { it.q.i !in answers }
        for (a in fresh) answers[a.q.i] = if (tkey != null) a.copy(sec = spent / maxOf(1, fresh.size)) else a
        if (fresh.isNotEmpty()) run.test?.let { t -> val snap = answers.values.toList(); scope.launch(Dispatchers.IO) { Vocab.saveProgress(t, snap) } }
        if (commitMode[0]) return
        val done = res.map { it.q.i }.toSet()
        val wrong = res.filter { !it.correct }.map { it.q }
        queue.removeAll { it.i in done }
        // Kendi çalışmasında kart / yazma: yanlış bilinen birkaç soru sonra tekrar gelir (puan ilk cevaptan)
        if (selfStudy && (run.source == "learn" || run.source == "path")) {
            // Öğren dersi: yanlış yapılan soru dersin sonunda tekrar gelir (eşleştirme hariç)
            for (q in wrong) if (q.method != "match" && q.method !in NO_SCORE) queue.add(q)
        } else if (selfStudy) for (q in wrong) if (q.method == "flip" || q.method == "write") queue.add(minOf(3, queue.size), q)
        if (queue.isEmpty()) finish()
    }

    // Okul sınavı süresi: süre bitince cevaplananlar teslim edilir
    LaunchedEffect(deadline) {
        if (deadline == null) return@LaunchedEffect
        while (!finished) {
            left = deadline - System.currentTimeMillis()
            if ((left ?: 0L) <= 0L) { finish(); break }
            delay(1000)
        }
    }

    LaunchedEffect(Unit) { if (queue.isEmpty() && answers.isNotEmpty()) finish() }
    var askSubmit by remember { mutableStateOf(false) }
    // Testten çıkış hakkı (her "Çık" bir hak); test sürerken telefon Orbit'e kilitli
    var exitsLeft by remember { mutableIntStateOf(run.test?.exitsLeft ?: 0) }
    var askExit by remember { mutableStateOf(false) }
    androidx.compose.runtime.DisposableEffect(run.test?.testRunId) {
        if (run.test != null) app.orbit.data.TestLock.runId = run.test.testRunId
        onDispose { if (app.orbit.data.TestLock.runId == run.test?.testRunId) app.orbit.data.TestLock.runId = null }
    }
    if (finished && app.orbit.data.TestLock.runId == run.test?.testRunId) app.orbit.data.TestLock.runId = null
    if (askExit) {
        val t = run.test
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { askExit = false },
            title = { Text(if (exitsLeft > 0) "Testten çıkılsın mı?" else "Çıkış hakkın bitti") },
            text = { Text(if (exitsLeft > 0) "Cevapların kayıtlı, sonra kaldığın yerden devam edersin. Bir çıkış hakkın gider: ${exitsLeft - 1} hakkın kalır."
                          else "Bu testten artık çıkamazsın. Testi bitirince telefonun açılır. Arama yapabilirsin.") },
            confirmButton = {
                if (exitsLeft > 0 && t != null) TextButton(onClick = {
                    askExit = false
                    scope.launch {
                        val (ok, _) = withContext(Dispatchers.IO) { Vocab.exitTest(t) }
                        if (ok) { app.orbit.data.TestLock.runId = null; onExit() } else exitsLeft = 0
                    }
                }) { Text("Çık") } else TextButton(onClick = { askExit = false }) { Text("Tamam") }
            },
            dismissButton = { if (exitsLeft > 0) TextButton(onClick = { askExit = false }) { Text("Devam et") } },
        )
    }
    if (askSubmit) {
        val left = total - answers.keys.count { k -> run.items.any { it.i == k && it.method !in NO_SCORE } }
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { askSubmit = false },
            title = { Text("Testi teslim et?") },
            text = { Text(if (left > 0) "$left soru cevaplanmadı. Teslim edersen bunlar yanlış sayılır ve test biter." else "Test teslim edilecek.") },
            confirmButton = { TextButton(onClick = { askSubmit = false; finish() }) { Text("Teslim et") } },
            dismissButton = { TextButton(onClick = { askSubmit = false }) { Text("Devam et") } },
        )
    }
    // Görev testi: ekrandan çıkınca ya da uygulama arka plana geçince panele "duraklatıldı" bildir
    val owner = androidx.compose.ui.platform.LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(run.test?.testRunId) {
        val t = run.test
        val obs = androidx.lifecycle.LifecycleEventObserver { _, e ->
            if (t != null && !finished && e == androidx.lifecycle.Lifecycle.Event.ON_STOP) {
                bank(); seg[0] = 0L
                kotlinx.coroutines.CoroutineScope(Dispatchers.IO).launch { Vocab.pauseTest(t) }
            }
            if (t != null && !finished && e == androidx.lifecycle.Lifecycle.Event.ON_START && seg[0] == 0L) seg[0] = System.currentTimeMillis()
        }
        owner.lifecycle.addObserver(obs)
        onDispose {
            owner.lifecycle.removeObserver(obs)
            if (t != null && !finished) bank()
            if (t != null && !finished) kotlinx.coroutines.CoroutineScope(Dispatchers.IO).launch { Vocab.pauseTest(t) }
        }
    }
    if (finished || queue.isEmpty()) {
        Column(Modifier.fillMaxSize()) { ResultScreen(s, run, run.items.mapNotNull { answers[it.i] }.filter { it.q.method !in NO_SCORE }, summary, onExit, onRun) }
        return
    }
    val q = queue.first()
    val group = when (q.method) {
        "match" -> queue.takeWhile { it.method == "match" }.distinctBy { it.card?.id }.take(5)
        "b_match" -> queue.takeWhile { it.method == "b_match" }.distinctBy { it.item }.take(5)
        else -> listOf(q)
    }
    Column(Modifier.fillMaxSize()) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        val school = run.test?.school == true
        // Görev testi: "Çık" testi teslim etmez (cevaplar kayıtlı, sonra kaldığı yerden devam); teslim ayrı ve onaylı
        if (run.test != null) TextButton(onClick = { askExit = true }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp)) {
            Text(if (exitsLeft > 0) "‹ Çık ($exitsLeft)" else "🔒")
        }
        else TextButton(onClick = { if (answers.isEmpty()) onExit() else finish() }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp)) { Text("‹ Bitir") }
        Column(Modifier.weight(1f)) {
            Text(run.title, color = C.muted, fontSize = 12.sp, maxLines = 1)
            val secName = run.test?.sections?.getOrNull(q.sec)?.title
            Text(when {
                q.method == "intro" -> "✨ Yeni kelime"
                q.method == "lern" -> run.items.filter { it.method == "lern" }.let { l -> "📖 Kural " + (l.indexOfFirst { it.i == q.i } + 1) + " / " + l.size }
                q.method == "adim" || q.method == "ex" -> "🪜 Örnek – nasıl çözülür?"
                run.source == "path" && q.dir == "guided" -> "✏️ Şimdi sen: örnekteki gibi çöz"
                run.source == "path" && run.method == "path1" -> "✏️ Sen dene · " + (if (q.method in MATH_METHODS) mathMethodName(q.method) else subjMethodName(q.method, run.subject))
                secName != null -> "${('A' + q.sec)} · $secName"
                q.method in SCHOOL_METHODS -> schoolMethodName(q.method)
                q.method in MATH_METHODS -> mathMethodName(q.method)
                q.method in SUBJ_METHODS -> subjMethodName(q.method, run.subject ?: run.test?.subject)
                else -> methodName(q.method)
            }, color = C.text, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
        }
        left?.let { ms ->
            val sec = (ms / 1000).coerceAtLeast(0)
            Text("⏱ %d:%02d".format(sec / 60, sec % 60), color = if (sec < 120) C.bad else C.text, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(horizontal = 4.dp))
        }
        val introIds = run.items.filter { it.method in NO_SCORE }.map { it.i }.toSet()
        val real = answers.values.filter { it.q.i !in introIds }
        if (run.test != null) TextButton(onClick = { askSubmit = true }, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 4.dp)) { Text(if (school) "Teslim et" else "Bitir") }
        Text(if (Speak.on) "🔊" else "🔇", fontSize = 18.sp, modifier = Modifier.clip(RoundedCornerShape(16.dp)).clickable { Speak.on = !Speak.on }.padding(6.dp))
        Muted("${real.size} / $total · ✓ ${real.count { it.correct }}", 13)
    }
    LxProgress(answers.keys.count { k -> run.items.any { it.i == k && it.method !in NO_SCORE } }.toFloat() / total.coerceAtLeast(1),
        Lx.color(run.subject ?: run.test?.subject ?: if (q.method in MATH_METHODS) "math" else Lang.code.value), Modifier.fillMaxWidth().padding(top = 4.dp))
    Spacer(Modifier.height(8.dp))
    Box(Modifier.weight(1f).fillMaxWidth()) {
    androidx.compose.runtime.CompositionLocalProvider(LocalCommitMode provides commitMode) {
    key(q.i, queue.size) {
        when (q.method) {
            "write" -> WriteQ(q) { record(listOf(it)) }
            "quiz" -> QuizQ(s, q) { record(listOf(it)) }
            "match" -> MatchQ(group) { record(it) }
            "build" -> BuildQ(q) { record(listOf(it)) }
            "sentence" -> SentenceQ(q) { record(listOf(it)) }
            "intro" -> IntroQ(q) { record(listOf(it)) }
            in TEACH_METHODS -> LearnCardQ(q) { record(listOf(it)) }
            in SCHOOL_METHODS -> SchoolQ(q) { record(listOf(it)) }
            "b_match" -> SubjMatchQ(group) { record(it) }
            in SUBJ_METHODS -> SubjQ(q) { record(listOf(it)) }
            in MATH_METHODS -> androidx.compose.runtime.CompositionLocalProvider(LocalMathCopy provides (run.test == null && !run.assigned)) {
                MathQ(q, run.test?.answerMode ?: run.mode) { record(listOf(it)) }
            }
            else -> FlipQ(q) { record(listOf(it)) }
        }
    }
    }
    if (q.method != "match" && q.method != "b_match") ReportFlag(q, Modifier.align(Alignment.TopEnd).padding(top = 4.dp, end = 4.dp))
    // Öğrenme yolu: soruyla ilgili bilgi kartını yeniden açma
    q.data?.optJSONObject("_hint")?.let { h ->
        var showHint by remember(q.i) { mutableStateOf(false) }
        androidx.compose.material3.TextButton(onClick = { showHint = true }, modifier = Modifier.align(Alignment.TopEnd).padding(end = 40.dp)) { Text("💡", fontSize = 18.sp) }
        if (showHint) androidx.compose.material3.AlertDialog(onDismissRequest = { showHint = false },
            title = { Text("📖 " + h.optString("title")) },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) { for (l in h.optString("text").split("\n").filter { it.isNotBlank() }) Text(if (l.startsWith("- ")) "•  " + l.drop(2) else l, fontSize = 15.sp) } },
            confirmButton = { androidx.compose.material3.TextButton(onClick = { showHint = false }) { Text("Tamam") } })
    }
    }
    }
}

internal fun askFr(q: VQ) = q.dir != "de_fr"
internal fun loc(fr: Boolean) = if (fr) Lang.locale else Locale.GERMAN
internal fun flag(fr: Boolean) = if (fr) "${Lang.flag} ${Lang.name}" else "🇩🇪 Almanca"

/** Soru düzeni: üstte içerik (gerekirse kendi içinde kayar), altta sabit düğmeler; klavye açılınca düğmeler klavyenin hemen üstünde kalır */
@Composable
internal fun QLayout(body: @Composable ColumnScope.() -> Unit, actions: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp), content = body)
        Column(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 6.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = actions)
    }
}

/** Klavye açık mı (açıkken soru kutusu küçülür) */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun imeOpen(): Boolean = WindowInsets.isImeVisible

@Composable
internal fun QuestionBox(label: String, text: String, sub: String?, sayFr: Boolean, tts: Tts, answer: String? = null, answerColor: Color = C.good) {
    val small = imeOpen()
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(horizontal = 12.dp, vertical = if (small) 6.dp else 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (!small) Muted("$label" + (sub?.let { " · $it" } ?: ""), 12)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(text, color = C.text, fontSize = if (text.length > 40) (if (small) 16.sp else 19.sp) else (if (small) 21.sp else 25.sp), fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.weight(1f, fill = false))
            Text("🔊", fontSize = 18.sp, modifier = Modifier.clip(RoundedCornerShape(20.dp)).clickable { tts.say(text, loc(sayFr)) }.padding(6.dp))
        }
        answer?.let { Text("→ $it", color = answerColor, fontSize = if (it.length > 40) 16.sp else 20.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center) }
    }
}

/** Kısa sonuç satırı (yazma soruları) */
@Composable
private fun ResultLine(r: Vocab.Check, given: String, practice: Boolean, practiceOk: Boolean) {
    val (txt, col) = when {
        practiceOk -> "✓ Güzel, doğru yazdın" to C.good
        practice -> ("✗ " + (r.note ?: "Yanlış") + " · istersen doğrusunu yazıp dene") to C.bad
        r.grade == Vocab.Grade.NEAR -> "≈ ${r.note}" to C.warn
        else -> "✓ Doğru!" to C.good
    }
    Text(txt, color = col, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
    if (practice && given.isNotBlank()) Muted("Senin cevabın: $given", 12)
}

/** Görev testinde cevap, sonuç gösterilir gösterilmez kaydedilir (çıkıp girince aynı soru tekrar gelmesin). */
internal val LocalCommitMode = androidx.compose.runtime.staticCompositionLocalOf { BooleanArray(1) }

/** "Devam ›": göründüğü an cevabı yalnız kaydeder (ilerlemeden), basınca sonraki soruya geçer */
@Composable
internal fun DevamButton(modifier: Modifier = Modifier.fillMaxWidth(), onClick: () -> Unit) {
    val cm = LocalCommitMode.current
    LaunchedEffect(Unit) { cm[0] = true; try { onClick() } finally { cm[0] = false } }
    BigButton("Devam ›", modifier = modifier, onClick = onClick)
}

@Composable
internal fun BigButton(text: String, color: Color = C.accent, enabled: Boolean = true, modifier: Modifier = Modifier.fillMaxWidth(), onClick: () -> Unit) {
    Button(enabled = enabled, onClick = onClick, modifier = modifier.height(54.dp), shape = RoundedCornerShape(27.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = if (color == C.warn || color == C.good) Lx.ink else Color.White)) {
        Text(text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center)
    }
}

/** ✨ Öğren dersinde yeni kelime: "Zaten biliyorum" (doğru sayılır) ya da "Yeni, öğreneyim" (puanlanmaz). Sağa / sola kaydırılabilir. */
@Composable
private fun IntroQ(q: VQ, onResult: (VAns) -> Unit) {
    val c = q.card ?: return
    val tts = rememberTts()
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val limit = with(density) { 110.dp.toPx() }
    val offset = remember { Animatable(0f) }
    fun answer(known: Boolean) = onResult(VAns(if (known) q.copy(method = "flip") else q, known))
    LaunchedEffect(c.id) { delay(300); if (Speak.on) tts.say(c.fr, Lang.locale) }
    QLayout(body = {
    Box(
        Modifier.fillMaxWidth()
            .graphicsLayer { translationX = offset.value; rotationZ = offset.value / 40f }
            .pointerInput(c.id) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        val v = offset.value
                        scope.launch {
                            if (kotlin.math.abs(v) > limit) { offset.animateTo(if (v > 0) limit * 4 else -limit * 4, tween(150)); answer(v > 0) }
                            else offset.animateTo(0f, tween(150))
                        }
                    },
                ) { _, d -> scope.launch { offset.snapTo(offset.value + d) } }
            }
            .clip(RoundedCornerShape(20.dp))
            .background(when { offset.value > limit / 2 -> C.good.copy(alpha = 0.35f); offset.value < -limit / 2 -> C.warn.copy(alpha = 0.35f); else -> C.surface2 })
            .border(1.dp, C.line, RoundedCornerShape(20.dp)),
    ) {
        Column(Modifier.fillMaxWidth().padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("${Lang.flag} ${Lang.name}", 13)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(c.fr, color = C.text, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.weight(1f, fill = false))
                TextButton(onClick = { tts.say(c.fr, Lang.locale) }) { Text("🔊", fontSize = 22.sp) }
            }
            Muted("🇩🇪 Almanca", 13)
            Text(c.de, color = C.text, fontSize = 22.sp, textAlign = TextAlign.Center)
            c.ex?.let { Text("„$it“", color = C.muted, fontSize = 14.sp, textAlign = TextAlign.Center) }
        }
    }
    Muted("Sağa kaydır: biliyorum · Sola kaydır: öğreneyim. Her iki durumda da kelime birazdan alıştırmalarda sorulacak.", 12)
    }, actions = {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        BigButton("📖 Yeni, öğreneyim", C.warn, modifier = Modifier.weight(1f)) { answer(false) }
        BigButton("✓ Zaten biliyorum", C.good, modifier = Modifier.weight(1f)) { answer(true) }
    }
    })
}

/** 🃏 Kart çevir */
@Composable
private fun FlipQ(q: VQ, onResult: (VAns) -> Unit) {
    val c = q.card ?: return
    val tts = rememberTts()
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val fr = askFr(q)
    val front = if (fr) c.fr else c.de
    val back = if (fr) c.de else c.fr
    var flipped by remember { mutableStateOf(false) }
    val rot = remember { Animatable(0f) }
    val offset = remember { Animatable(0f) }
    val limit = with(density) { 110.dp.toPx() }
    var done by remember { mutableStateOf(false) }
    LaunchedEffect(flipped) { rot.animateTo(if (flipped) 180f else 0f, tween(420)) }
    fun decide(known: Boolean) {
        if (done) return; done = true
        scope.launch { offset.animateTo(if (known) limit * 5 else -limit * 5, tween(220)); onResult(VAns(q, known)) }
    }
    fun size(t: String) = if (t.length > 60) 18.sp else if (t.length > 28) 23.sp else 32.sp
    QLayout(body = {
    Box(Modifier.fillMaxWidth().height(380.dp).padding(top = 8.dp)) {
        // arkadaki deste
        Box(Modifier.fillMaxSize().padding(horizontal = 24.dp).offset(y = 24.dp).clip(RoundedCornerShape(30.dp)).background(Color(0x4D5B4BD8)))
        Box(Modifier.fillMaxSize().padding(horizontal = 12.dp).offset(y = 12.dp).clip(RoundedCornerShape(30.dp)).background(Color(0x805B4BD8)))
        Box(
            Modifier.fillMaxSize()
                .graphicsLayer { translationX = offset.value; rotationZ = offset.value / 18f }
                .pointerInput(c.id) {
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            val v = offset.value
                            if (kotlin.math.abs(v) > limit) decide(v > 0) else scope.launch { offset.animateTo(0f, tween(180)) }
                        },
                        onHorizontalDrag = { ch, d -> ch.consume(); scope.launch { offset.snapTo(offset.value + d) } },
                    )
                }
                .clickable { flipped = !flipped },
        ) {
            Box(
                Modifier.fillMaxSize().graphicsLayer { rotationY = rot.value; cameraDistance = 14 * density.density }
                    .clip(RoundedCornerShape(30.dp))
                    .background(Brush.linearGradient(if (rot.value <= 90f) listOf(Color(0xFF7B5CFF), Color(0xFF4F7BFF)) else listOf(Color(0xFFFF9A5A), Color(0xFFF2557A))))
                    .drawBehind {
                        drawCircle(Color.White.copy(alpha = 0.14f), radius = 110.dp.toPx(), center = Offset(size.width + 20.dp.toPx(), -20.dp.toPx()))
                        drawCircle(Color.White.copy(alpha = 0.10f), radius = 70.dp.toPx(), center = Offset(-10.dp.toPx(), size.height + 10.dp.toPx()))
                    },
                contentAlignment = Alignment.Center,
            ) {
                val showBack = rot.value > 90f
                Column(Modifier.fillMaxSize().padding(22.dp).graphicsLayer { rotationY = if (showBack) 180f else 0f },
                    horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.clip(RoundedCornerShape(15.dp)).background(Color.White.copy(alpha = 0.22f)).padding(horizontal = 12.dp, vertical = 5.dp)) {
                        Text(flag(if (showBack) !fr else fr), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                    }
                    Spacer(Modifier.weight(1f))
                    val t = if (showBack) back else front
                    Text(t, color = Color.White, fontSize = size(t), fontWeight = FontWeight.Black, textAlign = TextAlign.Center, lineHeight = size(t) * 1.2f)
                    if (showBack) c.ex?.let { Spacer(Modifier.height(10.dp)); Text(it, color = Color.White.copy(alpha = 0.92f), fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center) }
                    Spacer(Modifier.weight(1f))
                    Text(if (showBack) "Biliyor muydun?" else "↻ Çevirmek için dokun", color = Color.White.copy(alpha = 0.85f), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
            val yes = (offset.value / limit).coerceIn(0f, 1f); val no = (-offset.value / limit).coerceIn(0f, 1f)
            if (yes > 0f) Text("BİLİYORUM", color = Color(0xFF1F9A48), fontSize = 20.sp, fontWeight = FontWeight.Black,
                modifier = Modifier.align(Alignment.TopStart).padding(start = 20.dp, top = 64.dp).graphicsLayer { alpha = yes; rotationZ = -14f }
                    .clip(RoundedCornerShape(20.dp)).background(Color.White.copy(alpha = 0.92f)).border(4.dp, Color(0xFF1F9A48), RoundedCornerShape(20.dp)).padding(horizontal = 12.dp, vertical = 4.dp))
            if (no > 0f) Text("BİLMİYORUM", color = Color(0xFFD93A3A), fontSize = 20.sp, fontWeight = FontWeight.Black,
                modifier = Modifier.align(Alignment.TopEnd).padding(end = 20.dp, top = 64.dp).graphicsLayer { alpha = no; rotationZ = 14f }
                    .clip(RoundedCornerShape(20.dp)).background(Color.White.copy(alpha = 0.92f)).border(4.dp, Color(0xFFD93A3A), RoundedCornerShape(20.dp)).padding(horizontal = 12.dp, vertical = 4.dp))
        }
    }
    }, actions = {
    Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(22.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(70.dp).clip(CircleShape).background(C.bad).clickable { decide(false) }, contentAlignment = Alignment.Center) { Text("✕", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black) }
        Box(Modifier.size(54.dp).clip(CircleShape).background(C.surface2).clickable { flipped = !flipped; tts.say(if (!flipped) back else front, loc(if (!flipped) !fr else fr)) }, contentAlignment = Alignment.Center) { Text("↻", color = C.text, fontSize = 24.sp, fontWeight = FontWeight.Bold) }
        Box(Modifier.size(70.dp).clip(CircleShape).background(Color(0xFF4CC46C)).clickable { decide(true) }, contentAlignment = Alignment.Center) { Text("✓", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black) }
    }
    Text("← Bilmiyorum · Biliyorum →", color = C.muted, fontSize = 12.sp, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    })
}

/** Almanca / Fransızca özel harfler: imlecin olduğu yere eklenir */
@Composable
internal fun CharRow(fr: Boolean, value: TextFieldValue, set: (TextFieldValue) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        for (ch in if (!fr) listOf("ä", "ö", "ü", "ß", "Ä", "Ö", "Ü") else if (!Lang.fr) emptyList() else listOf("é", "è", "ê", "à", "â", "ç", "ô", "û", "î", "ï", "ë", "ù", "œ", "’", "«", "»")) {
            Box(Modifier.clip(RoundedCornerShape(8.dp)).background(C.surface2).clickable {
                val t = value.text; val a = value.selection.start.coerceIn(0, t.length); val b = value.selection.end.coerceIn(0, t.length)
                set(TextFieldValue(t.substring(0, a) + ch + t.substring(b), TextRange(a + ch.length)))
            }.padding(horizontal = 10.dp, vertical = 5.dp)) { Text(ch, color = C.text, fontSize = 16.sp) }
        }
    }
}

/** ✍️ Kelime yaz */
@Composable
private fun WriteQ(q: VQ, onResult: (VAns) -> Unit) {
    val c = q.card ?: return
    val scope = rememberCoroutineScope()
    val tts = rememberTts()
    val fr = askFr(q)
    val question = if (fr) c.fr else c.de
    val expected = if (fr) c.de else c.fr
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var result by remember { mutableStateOf<Vocab.Check?>(null) }
    var given by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    fun ok(r: Vocab.Check?) = r?.grade == Vocab.Grade.OK || r?.grade == Vocab.Grade.NEAR
    // Yanlış / bilmiyorum: doğrusunu yazarak alıştırma yapar (puan ilk cevaptan)
    val practice = result != null && !ok(result)
    val practiceOk = practice && ok(Vocab.check(input.text, expected))
    fun next() { onResult(VAns(q, ok(result), given)) }
    fun submit(giveUp: Boolean = false) {
        if (result != null) { next(); return }
        val r = if (giveUp) Vocab.Check(Vocab.Grade.WRONG, null) else Vocab.check(input.text, expected)
        given = input.text
        result = r
        if (Speak.on) tts.say(expected, loc(!fr))
        if (!ok(r)) { input = TextFieldValue(""); runCatching { focus.requestFocus() } }
    }
    QLayout(body = {
    QuestionBox(flag(fr), question, if (fr) "Almancasını yaz" else "${Lang.acc} yaz", fr, tts,
        answer = if (result != null) expected else null, answerColor = if (ok(result)) C.good else C.warn)
    result?.let { ResultLine(it, given, practice, practiceOk) }
    OutlinedTextField(
        input, { if (result == null || practice) input = it }, modifier = Modifier.fillMaxWidth().focusRequester(focus),
        singleLine = true, label = { Text(if (practice) "✍️ Doğrusunu yazıp dene (isteğe bağlı)" else flag(!fr)) },
        isError = practice && input.text.isNotBlank() && !practiceOk,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { submit() }),
    )
    val r = result
    if (r == null || practice) CharRow(!fr, input) { input = it }
    if (r != null && !practice && !imeOpen()) c.ex?.let { Muted(it, 12) }
    }, actions = {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (result == null) {
            Button(onClick = { submit(true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum, göster", color = C.text) }
            BigButton("Kontrol et", enabled = input.text.isNotBlank(), modifier = Modifier.weight(1f)) { submit() }
        } else DevamButton() { next() }
    }
    })
}

/** ✅ Seçmeli test: seç → "Cevabı onayla" → 4 seçeneğin de anlamı gösterilir */
@Composable
private fun QuizQ(s: VState, q: VQ, onResult: (VAns) -> Unit) {
    val c = q.card ?: return
    val tts = rememberTts()
    val fr = askFr(q)
    val options = remember(c.id) { Vocab.optionCards(s, c, answerFr = !fr) }
    var chosen by remember { mutableStateOf<String?>(null) }
    var confirmed by remember { mutableStateOf(false) }
    var first by remember { mutableStateOf<Boolean?>(null) } // ilk cevap puanlanır
    var firstGiven by remember { mutableStateOf<String?>(null) }
    QLayout(body = {
    QuestionBox(flag(fr), if (fr) c.fr else c.de, if (fr) "Almancası hangisi?" else "${Lang.gen} hangisi?", fr, tts)
    for (o in options) {
        val isRight = o.id == c.id
        val text = if (fr) o.de else o.fr
        val meaning = if (fr) o.fr else o.de
        val bg = when {
            !confirmed && chosen == o.id -> C.accent.copy(alpha = 0.3f)
            !confirmed -> C.surface2
            isRight -> C.good.copy(alpha = 0.4f)
            chosen == o.id -> C.bad.copy(alpha = 0.4f)
            else -> C.surface2
        }
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(bg)
                .border(2.dp, if (!confirmed && chosen == o.id) C.accent else if (confirmed && isRight) C.good else C.line, RoundedCornerShape(20.dp))
                .clickable(enabled = !confirmed) { chosen = o.id }
                .padding(vertical = 12.dp, horizontal = 14.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text((if (confirmed && isRight) "✓ " else if (confirmed && chosen == o.id) "✗ " else "") + text, color = C.text, fontSize = 18.sp, textAlign = TextAlign.Center)
            if (confirmed) Text("= $meaning", color = C.muted, fontSize = 14.sp, textAlign = TextAlign.Center)
        }
    }
    }, actions = {
    if (!confirmed) BigButton("Cevabı onayla", enabled = chosen != null) {
        confirmed = true
        if (first == null) { first = chosen == c.id; firstGiven = options.firstOrNull { it.id == chosen }?.let { if (fr) it.de else it.fr } }
        if (Speak.on) tts.say(if (fr) c.de else c.fr, loc(!fr))
    } else {
        Text(if (chosen == c.id) "✓ Doğru!" else "✗ Doğrusu: ${if (fr) c.de else c.fr}", color = if (chosen == c.id) C.good else C.bad, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (chosen != c.id) Button(onClick = { confirmed = false; chosen = null }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("↻ Tekrar dene", color = C.text) }
            DevamButton(modifier = Modifier.weight(1f)) { onResult(VAns(q, first == true, firstGiven)) }
        }
    }
    })
}

/** 🔗 Eşleştir: soldaki kelimeye dokun, sonra sağdaki karşılığına. Yanlış eşleşen kelime yanlış sayılır. */
@Composable
private fun MatchQ(items: List<VQ>, onResult: (List<VAns>) -> Unit) {
    val scope = rememberCoroutineScope()
    val tts = rememberTts()
    val fr = askFr(items.first())
    val right = remember { items.shuffled() }
    var sel by remember { mutableStateOf<Int?>(null) }
    val done = remember { mutableStateMapOf<Int, Boolean>() }
    val wrongOnce = remember { mutableStateMapOf<Int, Boolean>() }
    var flash by remember { mutableStateOf<Pair<Int, Int>?>(null) }
    fun left(q: VQ) = q.card?.let { if (fr) it.fr else it.de } ?: ""
    fun rightText(q: VQ) = q.card?.let { if (fr) it.de else it.fr } ?: ""
    QLayout(body = {
    Muted(if (fr) "${Lang.name} kelimeyi Almancasıyla eşleştir" else "Almanca kelimeyi ${Lang.ins} eşleştir", 13)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (q in items) {
                val isDone = done[q.i] == true
                MatchCell(left(q), when { isDone -> C.good.copy(alpha = 0.35f); flash?.first == q.i -> C.bad.copy(alpha = 0.4f); sel == q.i -> C.accent.copy(alpha = 0.35f); else -> C.surface2 }, !isDone) {
                    sel = q.i; if (Speak.on) tts.say(left(q), loc(fr))
                }
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (q in right) {
                val isDone = done[q.i] == true
                MatchCell(rightText(q), when { isDone -> C.good.copy(alpha = 0.35f); flash?.second == q.i -> C.bad.copy(alpha = 0.4f); else -> C.surface2 }, !isDone && sel != null) {
                    val l = sel ?: return@MatchCell
                    if (l == q.i) {
                        done[l] = true; sel = null

                    } else {
                        wrongOnce[l] = true
                        flash = l to q.i
                        scope.launch { delay(600); flash = null }
                    }
                }
            }
        }
    }
    if (wrongOnce.isNotEmpty()) Muted("Yanlış eşleştirdiğin kelimeler yanlış sayılır.", 12)
    }, actions = {
        if (done.size == items.size) DevamButton() { onResult(items.map { VAns(it, wrongOnce[it.i] != true) }) }
    })
}

@Composable
private fun MatchCell(text: String, bg: Color, enabled: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(16.dp)).background(bg)
            .border(1.dp, C.line, RoundedCornerShape(16.dp)).clickable(enabled = enabled, onClick = onClick).padding(8.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = C.text, fontSize = 15.sp, textAlign = TextAlign.Center) }
}

/** 🧩 Cümle kur: Almanca cümle verilir, Fransızca kelimeler doğru sıraya dizilir */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BuildQ(q: VQ, onResult: (VAns) -> Unit) {
    val sn = q.sent ?: return
    val tts = rememberTts()
    val tokens = remember { Vocab.tokens(sn.fr) }
    val pool = remember { mutableStateListOf<Int>().apply { addAll(tokens.indices.shuffled().let { if (tokens.size > 1 && it == tokens.indices.toList()) it.reversed() else it }) } }
    val placed = remember { mutableStateListOf<Int>() }
    var checked by remember { mutableStateOf<Boolean?>(null) }
    var first by remember { mutableStateOf<Boolean?>(null) } // ilk deneme puanlanır
    var firstBuilt by remember { mutableStateOf("") }
    val built = placed.joinToString(" ") { tokens[it] }
    QLayout(body = {
    QuestionBox(flag(false), sn.de, "${Lang.name} cümleyi kur", false, tts)
    Box(Modifier.fillMaxWidth().heightIn(min = 64.dp).clip(RoundedCornerShape(20.dp)).background(C.surface2)
        .border(2.dp, when (checked) { true -> C.good; false -> C.bad; null -> C.line }, RoundedCornerShape(20.dp)).padding(8.dp)) {
        if (placed.isEmpty()) Muted("Aşağıdaki kelimelere sırayla dokun", 13)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for (k in placed.toList()) QChip(tokens[k], C.accent.copy(alpha = 0.3f), checked == null) { placed.remove(k); pool.add(k) }
        }
    }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (k in pool.toList()) QChip(tokens[k], C.surface2, checked == null) { pool.remove(k); placed.add(k) }
    }
    if (checked != null) Text(if (checked == true) "✓ Doğru!" else "✗ Doğrusu: ${sn.fr}", color = if (checked == true) C.good else C.bad, fontSize = 17.sp, fontWeight = FontWeight.Bold)
    }, actions = {
    when (checked) {
        null -> BigButton("Kontrol et", enabled = pool.isEmpty()) {
            checked = Vocab.sameSentence(built, sn.fr)
            if (first == null) { first = checked; firstBuilt = built }
            if (Speak.on) tts.say(sn.fr, Lang.locale)
        }
        else -> Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (checked == false) Button(onClick = { pool.addAll(placed); placed.clear(); checked = null }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("↻ Tekrar dene", color = C.text) }
            DevamButton(modifier = Modifier.weight(1f)) { onResult(VAns(q, first == true, firstBuilt)) }
        }
    }
    })
}

@Composable
internal fun QChip(text: String, bg: Color, enabled: Boolean, onClick: () -> Unit) {
    Box(Modifier.clip(RoundedCornerShape(14.dp)).background(bg).border(1.dp, C.line, RoundedCornerShape(14.dp))
        .clickable(enabled = enabled, onClick = onClick).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Text(text, color = C.text, fontSize = 17.sp)
    }
}

/** 📝 Cümle çevir: cümlenin tamamı yazılır, örnek cevap gösterilir */
@Composable
private fun SentenceQ(q: VQ, onResult: (VAns) -> Unit) {
    val sn = q.sent ?: return
    val tts = rememberTts()
    val fr = askFr(q)
    val question = if (fr) sn.fr else sn.de
    val expected = if (fr) sn.de else sn.fr
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var result by remember { mutableStateOf<Vocab.Check?>(null) }
    var given by remember { mutableStateOf("") }
    fun ok() = result?.grade == Vocab.Grade.OK || result?.grade == Vocab.Grade.NEAR
    val practice = result != null && !ok()
    val practiceOk = practice && Vocab.checkSentence(input.text, expected).grade != Vocab.Grade.WRONG
    fun check(giveUp: Boolean) {
        given = input.text
        result = if (giveUp) Vocab.Check(Vocab.Grade.WRONG, null) else Vocab.checkSentence(input.text, expected)
        if (Speak.on) tts.say(expected, loc(!fr))
        if (!ok()) input = TextFieldValue("")
    }
    QLayout(body = {
    QuestionBox(flag(fr), question, if (fr) "Almancaya çevir" else "${Lang.dat} çevir", fr, tts,
        answer = if (result != null) expected else null, answerColor = if (ok()) C.good else C.warn)
    result?.let { ResultLine(it, given, practice, practiceOk) }
    OutlinedTextField(
        input, { if (result == null || practice) input = it }, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
        label = { Text(if (practice) "✍️ Doğrusunu yazıp dene (isteğe bağlı)" else flag(!fr)) },
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
    )
    val r = result
    if (r == null || practice) CharRow(!fr, input) { input = it }
    }, actions = {
    if (result == null) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(onClick = { check(true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum, göster", color = C.text) }
            BigButton("Kontrol et", enabled = input.text.isNotBlank(), modifier = Modifier.weight(1f)) { check(false) }
        }
    } else DevamButton() { onResult(VAns(q, ok(), given)) }
    })
}

private fun qText(q: VQ): Pair<String, String> {
    if (q.item != null) return when (q.method) { in MATH_METHODS -> mathText(q); in SUBJ_METHODS -> subjText(q); else -> schoolText(q) }
    val fr = askFr(q)
    q.card?.let { return if (fr) it.fr to it.de else it.de to it.fr }
    q.sent?.let { return if (q.method == "build" || !fr) it.de to it.fr else it.fr to it.de }
    return "" to ""
}

/** 6a görev testi sonucu / 6b kendi çalışması sonucu */
@Composable
private fun ResultScreen(s: VState, run: VRun, answers: List<VAns>, summary: JSONObject?, onExit: () -> Unit, onRun: (VRun) -> Unit) {
    val scope = rememberCoroutineScope()
    val good = answers.count { it.correct }
    val wrong = answers.filter { it.frac < 0.999 && it.q.method != "writing" }
    val total = answers.size
    var starting by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    QLayout(body = {
    Card {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (total == 0) {
                Text("Soru cevaplanmadı", color = C.text, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                BigButton("Tamam", onClick = onExit)
                return@Column
            }
            val t = run.test
            Text(if (t != null) (if (t.school) "🏫 " else "📝 ") + t.name else "🎉 Bitti", color = C.text, fontSize = 20.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            if (t?.school == true) SchoolOutcome(t, answers, summary)
            else {
            Text("$good / ${t?.questions ?: total}", color = C.text, fontSize = 34.sp, fontWeight = FontWeight.Bold)
            Text("✓ $good doğru · ✗ ${(t?.questions ?: total) - good} yanlış", color = C.text, fontSize = 15.sp)
            }
            when {
                summary == null -> Muted("Kaydediliyor…")
                summary.optBoolean("offline") -> Muted(if (t != null) "İnternet yok; sonuç internet gelince gönderilecek ve süren o zaman hesaplanacak." else "İnternet yok; sonuç sonra gönderilecek.")
                t?.school == true -> {}
                t != null -> TestOutcome(t, summary)
                else -> {
                    val prev = summary.optJSONObject("prev")
                    if (prev != null && prev.optInt("cards") > 0) {
                        val pp = prev.optInt("known") * 100 / prev.optInt("cards").coerceAtLeast(1)
                        val now = good * 100 / total
                        Text(
                            "Geçen sefer ${prev.optInt("known")} / ${prev.optInt("cards")} (%$pp) → bu sefer %$now " + when { now > pp -> "⬆ daha iyi!"; now < pp -> "⬇"; else -> "= aynı" },
                            color = if (now >= pp) C.good else C.warn, fontSize = 15.sp, textAlign = TextAlign.Center,
                        )
                    }
                    val lvl = run.method.removePrefix("path").toIntOrNull()
                    if (run.source == "path" && lvl != null) {
                        val now = good * 100 / total
                        if (now >= PathLesson.PASS) Text("⭐".repeat(lvl) + " Yıldız kazandın! (%$now)", color = C.warn, fontSize = 18.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                        else Text("%$now · yıldız için %${PathLesson.PASS} gerekiyor. Tekrar dene!", color = C.warn, fontSize = 15.sp, textAlign = TextAlign.Center)
                    }
                    Muted("Kendi çalışman süre kazandırmaz, ama her cevap kaydedilir.", 12)
                }
            }
        }
    }
    if (wrong.isNotEmpty()) Card {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Title("Yanlışlar")
            for (a in wrong) {
                val (qq, ans) = qText(a.q)
                Text("$qq → $ans", color = C.text, fontSize = 15.sp)
                a.given?.takeIf { it.isNotBlank() }?.let { Muted("Senin cevabın: $it", 12) }
            }
        }
    }
    err?.let { Text(it, color = C.bad, fontSize = 14.sp) }
    }, actions = {
    val again = wrong.filter { it.q.item == null || it.q.method in MATH_METHODS || (it.q.method in SUBJ_METHODS && it.q.method != "frei") }
    if (again.isNotEmpty()) BigButton("↻ Yanlışları tekrar çalış" + if (run.test != null) " (süre kazandırmaz)" else "", C.warn) {
        onRun(VRun(again.mapIndexed { k, a -> a.q.copy(i = k, sec = -1) }, if (again.any { it.q.method in MATH_METHODS }) "math" else run.method, run.dir, run.deckIds, "Yanlışlar", mode = run.test?.answerMode ?: run.mode, assigned = run.test != null || run.assigned,
            subject = run.subject ?: run.test?.subject?.takeIf { s -> SUBJECTS.any { it.code == s } }))
    }
    val t = run.test
    if (t != null) {
        if (summary?.optString("outcome") == "retry" && summary.optInt("attempts_left") > 0) BigButton(if (starting) "Hazırlanıyor…" else "↻ Testi tekrar (${summary.optInt("attempts_left")} hak)", C.accent, enabled = !starting) {
            starting = true
            scope.launch {
                withContext(Dispatchers.IO) { Vocab.startTest(t.runId) }
                    .onSuccess { nt -> onRun(VRun(nt.items, "test", "mixed", emptyList(), nt.name, test = nt)) }
                    .onFailure { err = "Başlatılamadı (internet?)"; starting = false }
            }
        }
    } else run.regen?.let { g ->
        BigButton(if (run.source == "learn") "▶ Sonraki ders" else "↻ Testi baştan yap (yeni sorular)", C.accent) {
            val items = g()
            if (items.isEmpty()) err = "Bu ünitede yeni ders kalmadı 🎉" else onRun(run.copy(items = items, id = System.nanoTime()))
        }
    }
    Button(onClick = onExit, modifier = Modifier.fillMaxWidth().height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Tamam", color = C.text) }
    })
}

@Composable
private fun TestOutcome(t: VTest, o: JSONObject) {
    val q = o.optInt("questions", t.questions).coerceAtLeast(1)
    val good = o.optInt("correct")
    val earned = o.optInt("earned")
    val mx = o.optInt("max", t.maxMinutes)
    if (o.optString("mode", t.mode) == "bar") {
        val pct = o.optInt("pct")
        Text("Baraj %${o.optInt("pass_pct", t.passPct)} · sen %$pct", color = C.text, fontSize = 15.sp)
        Text(if (o.optBoolean("passed")) "✓ Barajı geçtin → $earned dk kazandın" else "✗ Barajın altında kaldın", color = if (o.optBoolean("passed")) C.good else C.bad, fontSize = 18.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
    } else {
        Text("$good doğru × ${"%.1f".format(Locale.US, mx.toFloat() / q).removeSuffix(".0")} dk = $earned dk (en fazla $mx dk)", color = C.text, fontSize = 15.sp, textAlign = TextAlign.Center)
        Text("⏳ $earned dk kazandın", color = if (earned > 0) C.good else C.muted, fontSize = 20.sp, fontWeight = FontWeight.Bold)
    }
    Muted(when (o.optString("outcome")) {
        "approved" -> "Görev tamamlandı, süre eklendi."
        "submitted" -> "Diğer kanıtlarla birlikte onaya gönderildi."
        "retry" -> "Görev tamamlanmadı. Tekrar deneyebilirsin."
        "failed" -> "Görev tamamlanmadı; deneme hakkın bitti."
        else -> ""
    }, 13)
}

/** Okul testi / sınavı sonucu: puan, not, bölümler */
@Composable
private fun SchoolOutcome(t: VTest, answers: List<VAns>, o: JSONObject?) {
    fun n(x: Double) = "%.1f".format(Locale.US, x).removeSuffix(".0")
    val byI = answers.associateBy { it.q.i }
    val localMax = t.items.sumOf { it.points }
    val localScore = t.items.sumOf { (byI[it.i]?.frac ?: 0.0) * it.points }
    val score = o?.optDouble("score")?.takeIf { !it.isNaN() } ?: localScore
    val max = o?.optDouble("max_score")?.takeIf { !it.isNaN() && it > 0 } ?: localMax
    val grade = o?.optInt("grade", 0)?.takeIf { it in 1..6 }
    Text("${n(score)} / ${n(max)} puan", color = C.text, fontSize = 30.sp, fontWeight = FontWeight.Bold)
    grade?.let { g ->
        Text("Not: $g", color = when { g <= 2 -> C.good; g <= 4 -> C.warn; else -> C.bad }, fontSize = 26.sp, fontWeight = FontWeight.Bold)
    }
    val secs = o?.optJSONObject("sections")
    t.sections.forEachIndexed { k, sc ->
        val its = t.items.filter { it.sec == k }
        if (its.isEmpty()) return@forEachIndexed
        val sx = secs?.optJSONObject(k.toString())
        val got = sx?.optDouble("score")?.takeIf { !it.isNaN() } ?: its.sumOf { (byI[it.i]?.frac ?: 0.0) * it.points }
        val mx = sx?.optDouble("max")?.takeIf { !it.isNaN() } ?: its.sumOf { it.points }
        Row(Modifier.fillMaxWidth()) {
            Text("${('A' + k)} · ${sc.title}", color = C.text, fontSize = 15.sp, modifier = Modifier.weight(1f))
            Text("${n(got)} / ${n(mx)}", color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
        }
    }
    if (o == null) return
    if (o.optBoolean("offline")) return
    val earned = o.optInt("earned")
    if (o.optBoolean("needs_review")) Muted("✍️ Yazma bölümünü ebeveynin puanlayacak; not ve süre sonra kesinleşir.", 13)
    else Text(if (earned > 0) "⏳ $earned dk kazandın" else "Süre kazanılmadı", color = if (earned > 0) C.good else C.muted, fontSize = 18.sp, fontWeight = FontWeight.Bold)
    if (o.optString("mode") == "bar" && !o.optBoolean("needs_review")) Muted("Gereken not: ${o.optInt("pass_grade", t.passGrade)} veya daha iyi", 13)
    Muted(when (o.optString("outcome")) {
        "approved" -> "Görev tamamlandı, süre eklendi."
        "submitted" -> "Diğer kanıtlarla birlikte onaya gönderildi."
        "review" -> "Ebeveyn onayına gönderildi."
        "retry" -> "Görev tamamlanmadı. Tekrar deneyebilirsin."
        "failed" -> "Görev tamamlanmadı; deneme hakkın bitti."
        else -> ""
    }, 13)
}

/** Kendi çalışması için sorular üret */
fun genItems(decks: List<app.orbit.data.VDeck>, method: String, dir: String, src: String, count: Int, picked: Set<String>, recentWrong: Set<String>): List<VQ> {
    fun d() = if (dir == "mixed") (if (Math.random() < 0.5) "fr_de" else "de_fr") else dir
    val n = if (count <= 0) Int.MAX_VALUE else count
    if (isSentenceMethod(method)) {
        val all = decks.flatMap { it.sentences }.distinctBy { it.id }
        val pool = if (src == "wrong") all.filter { it.id in recentWrong } else all.shuffled()
        return pool.take(n).mapIndexed { k, sn -> VQ(method, sent = sn, dir = if (method == "build") "de_fr" else d(), i = k) }
    }
    val all = decks.flatMap { it.cards }.distinctBy { it.id }
    val pool: List<VCard> = when (src) {
        "wrong" -> all.filter { it.hard || it.id in recentWrong }.sortedByDescending { it.wrong }
        "pick" -> all.filter { it.id in picked }.shuffled()
        else -> all.sortedWith(compareBy<VCard>({ it.learned }, { it.box }, { -it.wrong }).thenBy { Math.random() })
    }
    return pool.take(n).shuffled().mapIndexed { k, c -> VQ(method, card = c, dir = d(), i = k) }
}

/** Akıllı seçim oranları (yüzde) */
val SMART_DEFAULT = linkedMapOf("hard" to 30, "due" to 25, "learning" to 15, "stale" to 10, "new" to 20)
val CAT_NAME = mapOf("hard" to "Zorlandıklarım", "due" to "Tekrar zamanı gelenler", "learning" to "Çalıştıklarım", "stale" to "Uzun süredir görmediklerim", "new" to "Yeniler", "known" to "Bildiklerim")

/** Son 14 günün başarı oranı (10 sorudan azsa null) */
fun recentAccuracy(s: VState): Double? {
    val cutoff = java.time.Instant.now().minusSeconds(14 * 86400L).toString()
    val r = s.recent.filter { it.at >= cutoff }
    val n = r.sumOf { it.cards }
    return if (n < 10) null else r.sumOf { it.known }.toDouble() / n
}

/** Kelime seç: smart | hard | new | all | pick */
fun pickWords(s: VState, cards: List<VCard>, src: String, n: Int, picked: Set<String> = emptySet(), ratios: Map<String, Int> = SMART_DEFAULT): List<VCard> {
    val all = cards.distinctBy { it.id }
    if (n <= 0 || all.isEmpty()) return emptyList()
    val byCat = all.shuffled().groupBy { it.cat(s.today) }
    val res = mutableListOf<VCard>()
    fun take(list: List<VCard>, k: Int) {
        var added = 0
        for (c in list) { if (res.size >= n || added >= k) break; if (res.none { it.id == c.id }) { res.add(c); added++ } }
    }
    when (src) {
        "pick" -> return all.filter { it.id in picked }.shuffled().take(n)
        "hard" -> { take(byCat["hard"].orEmpty(), n); take(byCat["due"].orEmpty() + byCat["learning"].orEmpty(), n) }
        "new" -> take(byCat["new"].orEmpty(), n)
        "smart" -> {
            val w = ratios.toMutableMap()
            recentAccuracy(s)?.let { acc ->
                if (acc >= 0.85) { w["new"] = (w["new"] ?: 0) + 10; w["hard"] = (w["hard"] ?: 0) + 5; w["due"] = ((w["due"] ?: 0) - 10).coerceAtLeast(0); w["learning"] = ((w["learning"] ?: 0) - 5).coerceAtLeast(0) }
                else if (acc < 0.6) { w["new"] = ((w["new"] ?: 0) - 10).coerceAtLeast(0); w["due"] = (w["due"] ?: 0) + 5; w["learning"] = (w["learning"] ?: 0) + 5 }
            }
            val tot = w.values.sum().coerceAtLeast(1)
            for ((cat, pct) in w) take(byCat[cat].orEmpty(), Math.round(n * pct / tot.toDouble()).toInt())
        }
    }
    // Eksik kalırsa: önce zor/tekrar/çalışılan, sonra yeni, en son bilinenler
    for (cat in listOf("hard", "due", "learning", "stale", "new", "known")) for (c in byCat[cat].orEmpty()) { if (res.size >= n) break; if (res.none { it.id == c.id }) res.add(c) }
    return res.shuffled()
}

/** Kelimenin durumuna göre soru şekli: yeni → eşleştir, zayıf → seçmeli, oturmuş → yaz */
fun autoMethod(c: VCard, day: java.time.LocalDate): String = when (c.cat(day)) {
    "new" -> "match"
    "hard" -> "quiz"
    else -> if (c.box <= 2) "quiz" else "write"
}

/** Karışık / seçili şekillerle soru listesi. methods boşsa Orbit seçer. */
fun buildQuestions(s: VState, decks: List<VDeck>, src: String, words: Int, methods: Map<String, Int>, dir: String, picked: Set<String> = emptySet(), ratios: Map<String, Int> = SMART_DEFAULT, sentences: Int = 0): List<VQ> {
    fun d() = if (dir == "mixed") (if (Math.random() < 0.5) "fr_de" else "de_fr") else dir
    val cards = decks.flatMap { it.cards }
    val sents = decks.flatMap { it.sentences }.shuffled()
    val out = mutableListOf<VQ>()
    if (methods.isEmpty()) {
        val ws = pickWords(s, cards, src, words, picked, ratios)
        val grouped = ws.map { it to autoMethod(it, s.today) }.let { l -> if (l.count { it.second == "match" } < 2) l.map { if (it.second == "match") it.first to "quiz" else it } else l }
        for (m in listOf("match", "quiz", "write")) for ((c, mm) in grouped) if (mm == m) out.add(VQ(m, card = c, dir = d()))
        val sn = if (sentences > 0) sentences else (words / 5)
        sents.take(sn).forEachIndexed { k, x -> out.add(VQ(if (k % 2 == 0) "build" else "sentence", sent = x, dir = if (k % 2 == 0) "de_fr" else d())) }
    } else {
        val wordTotal = methods.filterKeys { !isSentenceMethod(it) }.values.sum()
        val ws = pickWords(s, cards, src, wordTotal, picked, ratios)
        var pos = 0
        for ((m, n) in methods) {
            if (n <= 0) continue
            if (isSentenceMethod(m)) sents.filter { x -> out.none { it.sent?.id == x.id } }.take(n).forEach { out.add(VQ(m, sent = it, dir = if (m == "build") "de_fr" else d())) }
            else { ws.drop(pos).take(n).forEach { out.add(VQ(m, card = it, dir = d())) }; pos += n }
        }
    }
    return out.mapIndexed { k, q -> q.copy(i = k) }
}

/** Öğren dersi: 5 yeni kelime (tanıt → eşleştir → seç → yaz) + 5 tekrar + 2 cümle */
fun buildLesson(s: VState, d: VDeck): List<VQ> {
    val fresh = d.cards.filter { it.isNew && !it.opt }.ifEmpty { d.cards.filter { it.isNew } }.take(5)
    val review = d.cards.filter { !it.isNew && !it.learned }.sortedWith(compareBy<VCard>({ it.cat(s.today) != "hard" }, { it.cat(s.today) != "due" }, { it.box })).take(10 - fresh.size)
        .ifEmpty { d.cards.filter { it.learned }.shuffled().take(10 - fresh.size) }
    if (fresh.isEmpty() && review.isEmpty()) return emptyList()
    val out = mutableListOf<VQ>()
    fresh.forEach { out.add(VQ("intro", card = it, dir = "fr_de")) }
    if (fresh.size >= 2) fresh.shuffled().forEach { out.add(VQ("match", card = it, dir = "fr_de")) }
    (fresh + review).shuffled().forEach { out.add(VQ("quiz", card = it, dir = if (Math.random() < 0.5) "fr_de" else "de_fr")) }
    (fresh + review.filter { it.box >= 2 }).shuffled().take(5).forEach { out.add(VQ("write", card = it, dir = "de_fr")) }
    val sents = d.sentences.shuffled().take(2)
    sents.forEachIndexed { k, x -> out.add(VQ(if (k == 0) "build" else "sentence", sent = x, dir = "de_fr")) }
    return out.mapIndexed { k, q -> q.copy(i = k) }
}

/** Günlük seri: art arda çalışılan gün sayısı */
fun streak(s: VState): Int {
    val zone = java.time.ZoneId.of("Europe/Berlin")
    val days = s.recent.mapNotNull { runCatching { java.time.OffsetDateTime.parse(it.at).atZoneSameInstant(zone).toLocalDate() }.getOrNull() }.toSet()
    var d = s.today
    if (d !in days) d = d.minusDays(1)
    var n = 0
    while (d in days) { n++; d = d.minusDays(1) }
    return n
}
fun lessonsToday(s: VState): Int {
    val zone = java.time.ZoneId.of("Europe/Berlin")
    return s.recent.count { it.source == "learn" && runCatching { java.time.OffsetDateTime.parse(it.at).atZoneSameInstant(zone).toLocalDate() == s.today }.getOrDefault(false) }
}

/** Otomatik sesli okuma: genel ayar (telefonda saklanır) + o anki çalışmada açıp kapatma */
object Speak {
    var on by mutableStateOf(true)
    fun pref(): Boolean = app.orbit.data.Store.prefs().getBoolean("vocabAutoSpeak", true)
    fun setPref(v: Boolean) { app.orbit.data.Store.prefs().edit().putBoolean("vocabAutoSpeak", v).apply(); on = v }
}
