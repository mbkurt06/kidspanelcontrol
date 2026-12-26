package app.orbit.ui

import androidx.compose.foundation.layout.size
import androidx.compose.ui.graphics.Color
import app.orbit.data.MathItems
import app.orbit.data.SubjectItems
import app.orbit.data.Lang
import android.speech.tts.TextToSpeech
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import kotlinx.coroutines.delay
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.VCard
import app.orbit.data.VDeck
import app.orbit.data.VQ
import app.orbit.data.Tasks
import app.orbit.data.VState
import app.orbit.data.Vocab
import app.orbit.engine.SecRule
import app.orbit.service.Live
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.abs

/** 🇫🇷 Fransızca: bugünkü durum, gelen testler, üniteler, kendi desteleri */
@Composable
fun VocabScreen() {
    val scope = rememberCoroutineScope()
    val state by Vocab.state.collectAsState()
    val live by Live.state.collectAsState()
    val openRun by Vocab.openRun.collectAsState()
    var note by remember { mutableStateOf<String?>(null) }
    var page by StudyState.page // home | learn | custom | unit:<id> | deck:<id>
    var run by StudyState.run
    var testErr by remember { mutableStateOf<String?>(null) }
    // Görevden "Teste başla": arada başka sayfa (önceki ders / matematik) görünmesin, doğrudan test açılsın
    var opening by remember { mutableStateOf(false) }
    LaunchedEffect(Lang.code.value) {
        Vocab.cached()
        note = withContext(Dispatchers.IO) { Vocab.load() }
    }
    fun startTest(runId: String) {
        testErr = "Test hazırlanıyor…"
        scope.launch {
            withContext(Dispatchers.IO) { Vocab.startTest(runId) }
                .onSuccess { t -> testErr = null; opening = false; run = VRun(t.items, "test", "mixed", emptyList(), t.name.ifBlank { t.title }, test = t) }
                .onFailure { e ->
                    opening = false
                    val m = e.message.orEmpty()
                    testErr = when {
                        "no_attempts" in m -> "Bu testin deneme hakkı bitti."
                        "locked" in m -> "Bu görev henüz açılmadı."
                        "closed" in m -> "Bu görev artık açık değil."
                        else -> "Test başlatılamadı (internet?)"
                    }
                }
        }
    }
    val openPage by Vocab.openPage.collectAsState()
    LaunchedEffect(openPage) { openPage?.let { Vocab.openPage.value = null; run = null; page = it } }
    LaunchedEffect(openRun) { openRun?.let { Vocab.openRun.value = null; page = "home"; opening = true; startTest(it) } }
    if (opening && run == null) {
        Card { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Title("📝 Test açılıyor…")
            Muted("Birkaç saniye sürebilir.")
        } }
        return
    }
    val s = state
    if (s == null) {
        Card { Column(Modifier.padding(16.dp)) { Title("${Lang.flag} ${Lang.name}"); Muted(note ?: "Yükleniyor…") } }
        return
    }
    val closedNow = live.snapshot?.section?.section?.defaultRule == SecRule.BLOCKED
    if (closedNow && !s.settings.allowClosed && run?.test == null) {
        Card { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Title("${Lang.flag} ${Lang.name}")
            Muted("Kapalı saatlerde çalışılamıyor (ebeveyn ayarı).")
        } }
        return
    }
    val r = run
    when {
        r != null -> key(r.id) { RunSession(s, r, onExit = { run = null; scope.launch(Dispatchers.IO) { Vocab.load() } }, onRun = { run = it }) }
        page.startsWith("deck:") -> {
            val d = s.decks.firstOrNull { it.id == page.removePrefix("deck:") }
            if (d == null) page = "home" else DeckDetail(s, d, onBack = { page = "unit:${d.id}" }, onStudy = {
                run = VRun(d.cards.shuffled().mapIndexed { k, c -> VQ("flip", card = c, dir = "fr_de", i = k) }, "flip", "fr_de", listOf(d.id), d.shortName.first)
            })
        }
        page.startsWith("unit:") -> {
            val d = s.decks.firstOrNull { it.id == page.removePrefix("unit:") }
            if (d == null) page = "home" else UnitScreen(s, d, onBack = { page = "home" }, onWords = { page = "deck:${d.id}" }, onStart = { run = it })
        }
        page.startsWith("subj:") -> SubjectScreen(page.removePrefix("subj:"), onStart = { run = it }, onPath = { page = "path:" + page.removePrefix("subj:") })
        page == "math" -> MathScreen(onBack = { page = "home"; app.orbit.data.Vocab.openRun.value = null }, onStart = { run = it }, onPath = { page = "path:math" })
        page.startsWith("path:") -> {
            val c = page.removePrefix("path:")
            PathScreen(c, if (c == "math") "Matematik" else SUBJECTS.firstOrNull { it.code == c }?.de ?: c,
                onBack = { page = if (c == "math") "math" else "subj:$c" }, onStart = { run = it })
        }
        page == "learn" -> LearnScreen(s, onBack = { page = "home" }, onStart = { run = it })
        page == "custom" -> CustomTestScreen(s, onBack = { page = "home" }, onStart = { run = it })
        else -> VocabHome(s, note, testErr, onTest = { startTest(it) }, onUnit = { page = "unit:$it" }, onStart = { run = it }, onPage = { page = it })
    }
}

@Composable
private fun Pick(label: String, on: Boolean, modifier: Modifier = Modifier, sub: String? = null, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(16.dp)).background(if (on) C.accent.copy(alpha = 0.25f) else C.surface2)
            .border(2.dp, if (on) C.accent else C.line, RoundedCornerShape(16.dp)).clickable(onClick = onClick).padding(horizontal = 8.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(label, color = C.text, fontSize = 14.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center)
        sub?.let { Text(it, color = C.muted, fontSize = 11.sp, textAlign = TextAlign.Center) }
    }
}

private val DIRS get() = listOf("de_fr" to "🇩🇪 → ${Lang.flag}", "fr_de" to "${Lang.flag} → 🇩🇪", "mixed" to "🔀 Karışık")

private fun counts(cards: List<VCard>) = Triple(cards.count { it.isNew }, cards.count { !it.isNew && !it.learned }, cards.count { it.learned })

private fun recentWrong(s: VState): Set<String> = s.recent.take(20).flatMap { it.wrong }.toSet()

@Composable
private fun VocabHome(s: VState, note: String?, testErr: String?, onTest: (String) -> Unit, onUnit: (String) -> Unit, onStart: (VRun) -> Unit, onPage: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var newDeck by remember { mutableStateOf(false) }
    var settings by remember { mutableStateOf(false) }
    val live by Live.state.collectAsState()
    val tests = remember(live.lastSync) { Tasks.current().filter { it.test != null && it.open } }
    LxHero(Lang.code.value, Lang.name, s.decks.firstOrNull { !it.book.isNullOrBlank() }?.book, null) { LxNav.toLessons() }
    Card {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Spacer(Modifier.weight(1f))
                var speakPref by remember { mutableStateOf(Speak.pref()) }
                TextButton(onClick = { speakPref = !speakPref; Speak.setPref(speakPref) }) { Text(if (speakPref) "🔊 Sesli okuma açık" else "🔇 Sesli okuma kapalı", fontSize = 12.sp) }
                TextButton(onClick = { settings = true }) { Text("⚙") }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatBox("⏱", "${(s.stats.seconds + 59) / 60} dk", Modifier.weight(1f))
                StatBox("❓", "${s.stats.questions} soru", Modifier.weight(1f))
                StatBox("✓", "${s.stats.right}", Modifier.weight(1f), C.good)
                StatBox("✗", "${s.stats.wrong}", Modifier.weight(1f), C.bad)
            }
            Muted("Bugün", 12)
            note?.let { Muted(it, 12) }
        }
    }
    for (t in tests) {
        val tt = t.test!!
        Card(Modifier.clickable { onTest(t.runId) }) {
            Column(Modifier.fillMaxWidth().background(C.accent.copy(alpha = 0.15f)).padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("📝 YENİ TEST", color = C.accent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Text(tt.name.ifBlank { t.title }, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold)
                Muted("${tt.questions} soru · en fazla ${tt.maxMinutes} dk · " + (if (tt.mode == "bar") "baraj %${tt.passPct}" else "her doğru süre kazandırır") + " · hak ${tt.left}/${tt.attempts}", 13)
                tt.last?.let { Muted("Son deneme: ${it.correct}/${it.questions}" + if (it.passed) "" else " (geçemedin)", 12) }
                Button(onClick = { onTest(t.runId) }, colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text(if (tt.pending) "▶ Teste devam et" else "▶ Teste başla") }
            }
        }
    }
    testErr?.let { Text(it, color = C.warn, fontSize = 14.sp) }
    val st = remember(s) { streak(s) }
    val lt = remember(s) { lessonsToday(s) }
    BigTile("🚀", "Öğren", "Ders ders ilerle · bugün $lt / 2 ders" + if (st > 0) " · 🔥 $st gün" else "", C.accent) { onPage("learn") }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        BigTile("🧪", "Kendi testim", "Seç, oluştur, çöz", C.surface2, Modifier.weight(1f)) { onPage("custom") }
        BigTile("🎲", "Rastgele test", "15 soru, karışık", C.surface2, Modifier.weight(1f)) {
            val decks = s.decks.filter { it.book != null && it.cards.any { c -> !c.isNew } }.ifEmpty { s.decks.filter { it.book != null } }
            val gen = { buildQuestions(s, decks, "smart", 12, emptyMap(), "mixed", sentences = 3) }
            onStart(VRun(gen(), "mixed", "mixed", decks.map { it.id }, "🎲 Rastgele test", regen = gen, source = "selftest"))
        }
    }
    val due = remember(s) { Vocab.buildSession(s) }
    if (due.isNotEmpty() && s.decks.any { it.study }) Button(
        onClick = { onStart(VRun(due.mapIndexed { k, c -> VQ("flip", card = c, dir = s.settings.direction, i = k) }, "flip", s.settings.direction, emptyList(), "Bugünkü tekrar")) },
        modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = C.surface2),
    ) { Text("📅 Bugün tekrar zamanı gelenler (${due.size})", color = C.text) }
    val units = s.decks.filter { it.book != null }.sortedWith(compareBy({ it.book }, { it.unit ?: 99 }))
    for ((book, list) in units.groupBy { it.book!! }) {
        Title("📘 $book")
        for (d in list) UnitRow(d) { onUnit(d.id) }
    }
    val own = s.decks.filter { it.book == null }
    // Çocuk deste/kelime ekleyemez; ebeveynin kitapsız desteleri burada
    if (own.isNotEmpty()) Title("Diğer desteler")
    for (d in own) DeckRow(d) { onUnit(d.id) }
    if (newDeck) {
        var name by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { newDeck = false },
            title = { Text("Yeni deste") },
            text = { OutlinedTextField(name, { name = it }, label = { Text("Ad") }, singleLine = true) },
            confirmButton = {
                TextButton(enabled = name.isNotBlank(), onClick = {
                    newDeck = false
                    scope.launch { val id = withContext(Dispatchers.IO) { Vocab.addDeck(name) }; if (id != null) onUnit(id) }
                }) { Text("Oluştur") }
            },
            dismissButton = { TextButton(onClick = { newDeck = false }) { Text("Vazgeç") } },
        )
    }
    if (settings) VocabSettingsDialog(s) { settings = false }
}

@Composable
private fun BigTile(icon: String, title: String, sub: String, bg: androidx.compose.ui.graphics.Color, modifier: Modifier = Modifier.fillMaxWidth(), onClick: () -> Unit) {
    Row(
        modifier.clip(RoundedCornerShape(18.dp)).background(bg).border(1.dp, C.line, RoundedCornerShape(18.dp)).clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(icon, fontSize = 30.sp)
        Column {
            Text(title, color = C.text, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Text(sub, color = C.text.copy(alpha = 0.75f), fontSize = 12.sp)
        }
    }
}

/** 🚀 Öğren: ünite ünite dersler (hepsi açık) */
@Composable
private fun LearnScreen(s: VState, onBack: () -> Unit, onStart: (VRun) -> Unit) {
    val units = s.decks.filter { it.book != null && it.cards.isNotEmpty() }.sortedBy { it.unit ?: 99 }
    val st = streak(s); val lt = lessonsToday(s)
    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Geri") }
        Text("🚀 Öğren", color = C.text, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
    }
    Card {
        Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatBox("🔥", "$st gün", Modifier.weight(1f), C.warn)
            StatBox("🎯", "$lt / 2 ders", Modifier.weight(1f), if (lt >= 2) C.good else C.text)
            StatBox("✓", "${s.decks.filter { it.book != null }.sumOf { d -> d.cards.count { it.learned } }} kelime", Modifier.weight(1f), C.good)
        }
    }
    Muted("Her ders yaklaşık 5 dakika: yeni kelimeler önce tanıtılır, sonra eşleştir, seç, yaz ve cümle kur. Bir kelime farklı günlerde birkaç kez doğru bilinince \"öğrenildi\" olur.", 12)
    for (d in units) {
        val total = d.cards.size
        val learned = d.cards.count { it.learned }
        val started = d.cards.count { !it.isNew }
        val lessons = (total + 4) / 5
        val done = (started / 5).coerceAtMost(lessons)
        val (u, title) = d.shortName
        Card(Modifier.clickable {
            val gen = { buildLesson(s, d) }
            val items = gen()
            if (items.isNotEmpty()) onStart(VRun(items, "learn", "mixed", listOf(d.id), "$u · Ders ${(done + 1).coerceAtMost(lessons)}", regen = gen, source = "learn"))
        }) {
            Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(u, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                        if (title.isNotBlank()) Muted(title, 12)
                    }
                    Text(if (learned == total) "🏆" else "▶ Ders ${(done + 1).coerceAtMost(lessons)}/$lessons", color = C.accent, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                }
                Row(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(C.surface2)) {
                    if (learned > 0) Box(Modifier.weight(learned.toFloat()).fillMaxHeight().background(C.good))
                    if (started - learned > 0) Box(Modifier.weight((started - learned).toFloat()).fillMaxHeight().background(C.warn))
                    if (total - started > 0) Box(Modifier.weight((total - started).toFloat()).fillMaxHeight())
                }
                Muted("✓ $learned öğrenildi · $started başlandı · $total kelime", 12)
            }
        }
    }
}

/** 🧪 Kendi testini oluştur / kayıtlı testlerim */
@Composable
private fun CustomTestScreen(s: VState, onBack: () -> Unit, onStart: (VRun) -> Unit) {
    val decks = s.decks.filter { it.cards.isNotEmpty() }.sortedWith(compareBy({ it.book == null }, { it.unit ?: 99 }, { it.name }))
    val sel = remember { mutableStateMapOf<String, Boolean>() }
    var src by remember { mutableStateOf("smart") }
    var mixed by remember { mutableStateOf(true) }
    val counts = remember { mutableStateMapOf("quiz" to 10) }
    var total by remember { mutableIntStateOf(15) }
    var dir by remember { mutableStateOf("mixed") }
    var picking by remember { mutableStateOf(false) }
    val picked = remember { mutableStateMapOf<String, Boolean>() }
    var saveName by remember { mutableStateOf<String?>(null) }
    var mine by remember { mutableStateOf(Vocab.myTests()) }
    val chosen = decks.filter { sel[it.id] == true }

    fun specJson(name: String) = org.json.JSONObject().put("name", name).put("decks", org.json.JSONArray(chosen.map { it.id })).put("src", src)
        .put("mixed", mixed).put("total", total).put("dir", dir)
        .put("counts", org.json.JSONObject(counts.filterValues { it > 0 }.toMap()))
        .put("picked", org.json.JSONArray(picked.filterValues { it }.keys.toList()))
    fun runFrom(o: org.json.JSONObject): VRun? {
        val ds = (0 until (o.optJSONArray("decks")?.length() ?: 0)).mapNotNull { k -> s.decks.firstOrNull { it.id == o.getJSONArray("decks").getString(k) } }
        if (ds.isEmpty()) return null
        val cs = o.optJSONObject("counts")?.let { c -> c.keys().asSequence().associateWith { c.optInt(it) } } ?: emptyMap()
        val pk = o.optJSONArray("picked")?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() } ?: emptySet()
        val isMixed = o.optBoolean("mixed", true)
        val tot = o.optInt("total", 15)
        val gen = { buildQuestions(s, ds, o.optString("src", "smart"), if (isMixed) (tot * 4 / 5).coerceAtLeast(1) else 0, if (isMixed) emptyMap() else cs, o.optString("dir", "mixed"), pk, sentences = if (isMixed) tot - (tot * 4 / 5) else 0) }
        val items = gen()
        if (items.isEmpty()) return null
        return VRun(items, "mixed", o.optString("dir", "mixed"), ds.map { it.id }, "🧪 " + o.optString("name").ifBlank { "Kendi testim" }, regen = gen, source = "selftest")
    }

    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Geri") }
        Text("🧪 Kendi testim", color = C.text, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
    }
    if (mine.isNotEmpty()) {
        Title("Testlerim")
        for (o in mine) Card(Modifier.clickable { runFrom(o)?.let(onStart) }) {
            Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(o.optString("name"), color = C.text, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
                    Muted("${o.optJSONArray("decks")?.length() ?: 0} ünite · " + (if (o.optBoolean("mixed", true)) "karışık · ${o.optInt("total")} soru" else "seçili şekiller") + " · her seferinde yeni sorular", 12)
                }
                Text("▶", color = C.accent, fontSize = 18.sp)
                TextButton(onClick = { mine = mine.filter { it !== o }; Vocab.saveMyTests(mine) }) { Text("🗑") }
            }
        }
    }
    Card {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Title("Yeni test")
            Muted("1 · Üniteler", 13)
            FlowChips(decks, { sel[it.id] == true }, { d -> if (d.book != null) d.shortName.first else d.name }) { sel[it.id] = sel[it.id] != true }
            Muted("2 · Kelimeler", 13)
            for (row in listOf(listOf("smart" to "🧠 Akıllı", "hard" to "✗ Zorlandıklarım", "new" to "✨ Yeniler"), listOf("all" to "📚 Hepsi", "pick" to "☑️ Tek tek"))) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((k, l) in row) Pick(l, src == k, Modifier.weight(1f)) { src = k; if (k == "pick") picking = true }
            }
            if (src == "smart") Muted("Orbit zorlandığın, tekrar zamanı gelen, yeni ve uzun süredir görmediğin kelimeleri karıştırır.", 12)
            Muted("3 · Soru şekilleri", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pick("🔀 Karışık", mixed, Modifier.weight(1f), "Orbit seçsin") { mixed = true }
                Pick("🎛 Ben seçeyim", !mixed, Modifier.weight(1f)) { mixed = false }
            }
            if (mixed) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (x in listOf(10, 15, 20, 30)) Pick("$x", total == x, Modifier.weight(1f)) { total = x } }
            } else {
                for ((m, l, _) in STUDY_METHODS) Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(l, color = C.text, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    TextButton(onClick = { counts[m] = ((counts[m] ?: 0) - 5).coerceAtLeast(0) }) { Text("−", fontSize = 20.sp) }
                    Text("${counts[m] ?: 0}", color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    TextButton(onClick = { counts[m] = ((counts[m] ?: 0) + 5).coerceAtMost(50) }) { Text("+", fontSize = 20.sp) }
                }
            }
            Muted("Yön", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for ((k, lb) in DIRS) Pick(lb, dir == k, Modifier.weight(1f)) { dir = k } }
            val ok = chosen.isNotEmpty() && (mixed || counts.values.sum() > 0)
            Button(enabled = ok, onClick = { runFrom(specJson("Kendi testim"))?.let(onStart) }, modifier = Modifier.fillMaxWidth().height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("▶ Başla") }
            TextButton(enabled = ok, onClick = { saveName = chosen.joinToString(", ") { if (it.book != null) it.shortName.first else it.name } }) { Text("💾 Testlerime kaydet") }
            if (chosen.isEmpty()) Muted("Önce en az bir ünite seç.", 12)
        }
    }
    if (picking) {
        val pool = chosen.flatMap { it.cards }
        AlertDialog(
            onDismissRequest = { picking = false },
            title = { Text("Kelimeleri seç") },
            text = {
                Column(Modifier.height(420.dp).verticalScroll(rememberScrollState())) {
                    if (pool.isEmpty()) Muted("Önce ünite seç.", 12)
                    for (c in pool) Row(Modifier.fillMaxWidth().clickable { picked[c.id] = picked[c.id] != true }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (picked[c.id] == true) "☑" else "☐", color = C.accent, fontSize = 20.sp)
                        Text("  ${c.fr} – ${c.de}", color = if (c.hard) C.warn else C.text, fontSize = 15.sp)
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picking = false }) { Text("Tamam (${picked.count { it.value }})") } },
        )
    }
    saveName?.let { n0 ->
        var name by remember { mutableStateOf(n0) }
        AlertDialog(
            onDismissRequest = { saveName = null },
            title = { Text("Testi kaydet") },
            text = { OutlinedTextField(name, { name = it }, label = { Text("Ad") }, singleLine = true) },
            confirmButton = { TextButton(enabled = name.isNotBlank(), onClick = { mine = mine + specJson(name.trim()); Vocab.saveMyTests(mine); saveName = null }) { Text("Kaydet") } },
            dismissButton = { TextButton(onClick = { saveName = null }) { Text("Vazgeç") } },
        )
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun FlowChips(decks: List<VDeck>, on: (VDeck) -> Boolean, label: (VDeck) -> String, toggle: (VDeck) -> Unit) {
    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (d in decks) Pick(label(d), on(d), sub = null) { toggle(d) }
    }
}

@Composable
private fun StatBox(icon: String, text: String, modifier: Modifier, color: androidx.compose.ui.graphics.Color = C.text) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(C.surface2).padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(icon, fontSize = 14.sp)
        Text(text, color = color, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
    }
}

@Composable
private fun UnitRow(d: VDeck, onClick: () -> Unit) {
    val (_, l, k) = counts(d.cards)
    val hard = d.cards.count { it.hard }
    val (u, title) = d.shortName
    Card(Modifier.clickable(onClick = onClick)) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(u, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    if (title.isNotBlank()) Muted(title, 13)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("$k / ${d.cards.size}", color = C.good, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold)
                    if (hard > 0) Text("✗ $hard zor", color = C.bad, fontSize = 12.sp)
                }
            }
            if (d.cards.isNotEmpty()) LinearProgressIndicator(progress = { (k + l * 0.4f) / d.cards.size }, modifier = Modifier.fillMaxWidth(), color = C.good)
        }
    }
}

/** Ünite: 6 yöntem, yön, kelime kaynağı, soru sayısı */
@Composable
private fun UnitScreen(s: VState, d: VDeck, onBack: () -> Unit, onWords: () -> Unit, onStart: (VRun) -> Unit) {
    val last = remember { Vocab.lastPick() }
    var method by remember { mutableStateOf(STUDY_METHODS.firstOrNull { it.first == last.first }?.first ?: "flip") }
    var dir by remember { mutableStateOf(last.second) }
    var count by remember { mutableIntStateOf(last.third) }
    var src by remember { mutableStateOf("auto") } // auto | wrong | pick
    var picking by remember { mutableStateOf(false) }
    val picked = remember { mutableStateMapOf<String, Boolean>() }
    val rw = remember(s) { recentWrong(s) }
    val sentence = isSentenceMethod(method)
    if (sentence && src == "pick") src = "auto"
    fun gen() = genItems(listOf(d), method, dir, src, count, picked.filterValues { it }.keys, rw)
    val preview = remember(method, dir, count, src, picked.size, s) { gen() }
    val allWords = s.decks.flatMap { it.cards }.distinctBy { it.fr }.size
    val tooFew = when (method) { "quiz" -> allWords < 4; "match" -> preview.size < 2; else -> false }
    val (u, title) = d.shortName
    val (n, l, k) = counts(d.cards)
    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Geri") }
        Column(Modifier.weight(1f)) {
            Text(u, color = C.text, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            if (title.isNotBlank()) Muted(title, 13)
        }
        TextButton(onClick = onWords) { Text("📖 Kelimeler") }
    }
    Card {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Muted("${d.cards.size} kelime · ${d.sentences.size} cümle · yeni $n · öğreniliyor $l · öğrenildi $k · zor ${d.cards.count { it.hard }}", 12)
            Muted("Çalışma şekli", 13)
            for (row in STUDY_METHODS.chunked(3)) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((key, label, sub) in row) Pick(label, method == key, Modifier.weight(1f), sub) { method = key }
            }
            if (method != "build") {
                Muted("Yön", 13)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for ((key, lb) in DIRS) Pick(lb, dir == key, Modifier.weight(1f)) { dir = key } }
            }
            Muted(if (sentence) "Cümleler" else "Kelimeler", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pick("⚡ Otomatik", src == "auto", Modifier.weight(1f), "Orbit seçer") { src = "auto" }
                Pick("✗ Sadece yanlışlar", src == "wrong", Modifier.weight(1f), if (src == "wrong") "${preview.size}" else null) { src = "wrong" }
                if (!sentence) Pick("☑️ Ben seçeyim", src == "pick", Modifier.weight(1f), if (src == "pick") "${picked.count { it.value }} seçili" else null) { src = "pick"; picking = true }
            }
            Muted("Kaç soru", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (x in listOf(10, 20, 30, 0)) Pick(if (x == 0) "Hepsi" else "$x", count == x, Modifier.weight(1f)) { count = x }
            }
            Button(
                enabled = preview.isNotEmpty() && !tooFew,
                onClick = {
                    Vocab.savePick(method, dir, count)
                    onStart(VRun(preview, method, dir, listOf(d.id), "$u · ${methodName(method)}", regen = { gen() }))
                },
                modifier = Modifier.fillMaxWidth().height(54.dp), colors = ButtonDefaults.buttonColors(containerColor = C.accent),
            ) { Text("▶ Başla (${preview.size} soru)", fontSize = 16.sp) }
            when {
                tooFew -> Muted(if (method == "match") "Eşleştirme için en az 2 kelime gerekli." else "Test için en az 4 farklı kelime gerekli.", 12)
                preview.isEmpty() && src == "wrong" -> Muted("Bu ünitede yanlışın yok 🎉", 12)
                preview.isEmpty() && sentence -> Muted("Bu ünitede cümle yok.", 12)
                preview.isEmpty() -> Muted("Kelime yok.", 12)
            }
        }
    }
    if (picking) {
        AlertDialog(
            onDismissRequest = { picking = false },
            title = { Text("Kelimeleri seç") },
            text = {
                Column(Modifier.height(420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row {
                        TextButton(onClick = { d.cards.forEach { picked[it.id] = true } }) { Text("Hepsi") }
                        TextButton(onClick = { d.cards.filter { it.hard }.forEach { picked[it.id] = true } }) { Text("Zorlar") }
                        TextButton(onClick = { picked.clear() }) { Text("Hiçbiri") }
                    }
                    for (c in d.cards) {
                        Row(Modifier.fillMaxWidth().clickable { picked[c.id] = picked[c.id] != true }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(if (picked[c.id] == true) "☑" else "☐", color = C.accent, fontSize = 20.sp)
                            Text("  ${c.fr} – ${c.de}", color = if (c.hard) C.warn else C.text, fontSize = 15.sp)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picking = false }) { Text("Tamam (${picked.count { it.value }})") } },
        )
    }
}

@Composable
private fun DeckRow(d: VDeck, onClick: () -> Unit) {
    val (n, l, k) = counts(d.cards)
    Card(Modifier.clickable(onClick = onClick)) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(d.name, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
                Muted("${d.cards.size} kart", 13)
            }
            Muted((if (d.mine) "Sen ekledin" else "${d.by} ekledi") + " · yeni $n · öğreniliyor $l · öğrenildi $k", 12)
            if (d.cards.isNotEmpty()) LinearProgressIndicator(progress = { k.toFloat() / d.cards.size }, modifier = Modifier.fillMaxWidth(), color = C.good)
        }
    }
}

@Composable
private fun VocabSettingsDialog(s: VState, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    val dir = s.settings.direction
    var goal by remember { mutableIntStateOf(s.settings.dailyGoal) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Kelime ayarları") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Muted("Çalışma şekli ve yön ana ekrandan seçilir.", 12)
                Muted("Günlük hedef", 13)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { goal = (goal - 5).coerceAtLeast(5) }) { Text("−", fontSize = 22.sp) }
                    Text("$goal kart", color = C.text, fontSize = 18.sp)
                    TextButton(onClick = { goal = (goal + 5).coerceAtMost(200) }) { Text("+", fontSize = 22.sp) }
                }
            }
        },
        confirmButton = { TextButton(onClick = { onClose(); scope.launch(Dispatchers.IO) { Vocab.setSettings(dir, goal) } }) { Text("Kaydet") } },
        dismissButton = { TextButton(onClick = onClose) { Text("Vazgeç") } },
    )
}

@Composable
private fun DeckDetail(s: VState, d: VDeck, onBack: () -> Unit, onStudy: () -> Unit) {
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var msg by remember { mutableStateOf("") }
    var edit by remember { mutableStateOf<VCard?>(null) }
    var busy by remember { mutableStateOf(false) }
    var askDelete by remember { mutableStateOf<VCard?>(null) }
    val tts = rememberTts()
    val parsed = remember(text) { Vocab.parseLines(text) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = onBack) { Text("‹ Geri") }
        Text(d.name, color = C.text, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
    }
    Card {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val (n, l, k) = counts(d.cards)
            Muted((if (d.mine) "Sen ekledin" else "${d.by} ekledi") + " · ${d.cards.size} kart · yeni $n · öğreniliyor $l · öğrenildi $k", 13)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Çalışma alanımda", color = C.text, modifier = Modifier.weight(1f))
                Switch(checked = d.study, onCheckedChange = { on -> scope.launch(Dispatchers.IO) { Vocab.setStudy(d.id, on) } })
            }
            if (d.cards.isNotEmpty()) Button(onClick = onStudy, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = C.accent)) {
                Text("▶ Bu desteyi baştan sona çalış")
            }
        }
    }
    Title("Kartlar")
    for (c in d.cards.asReversed()) {
        Card {
            Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(c.fr, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
                    Text(c.de, color = C.muted, fontSize = 14.sp)
                    c.ex?.let { Text(it, color = C.muted, fontSize = 12.sp) }
                }
                Text(
                    when { c.isNew -> "yeni"; c.learned -> "✓ öğrenildi"; else -> "öğreniliyor" },
                    color = when { c.isNew -> C.muted; c.learned -> C.good; else -> C.warn }, fontSize = 12.sp,
                )
                TextButton(onClick = { tts.say(c.fr, Lang.locale) }) { Text("🔊") }
            }
        }
    }
    askDelete?.let { c ->
        AlertDialog(
            onDismissRequest = { askDelete = null },
            title = { Text("Kart silinsin mi?") },
            text = { Text("${c.fr} – ${c.de}") },
            confirmButton = { TextButton(onClick = { askDelete = null; scope.launch(Dispatchers.IO) { Vocab.editCard(c.id, c.fr, c.de, c.ex, true) } }) { Text("Sil", color = C.bad) } },
            dismissButton = { TextButton(onClick = { askDelete = null }) { Text("Vazgeç") } },
        )
    }
    edit?.let { c ->
        var fr by remember(c.id) { mutableStateOf(c.fr) }
        var de by remember(c.id) { mutableStateOf(c.de) }
        var ex by remember(c.id) { mutableStateOf(c.ex ?: "") }
        AlertDialog(
            onDismissRequest = { edit = null },
            title = { Text("Kartı düzenle") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(fr, { fr = it }, label = { Text(Lang.name) }, singleLine = true)
                    OutlinedTextField(de, { de = it }, label = { Text("Almanca") }, singleLine = true)
                    OutlinedTextField(ex, { ex = it }, label = { Text("Örnek cümle (isteğe bağlı)") })
                    TextButton(onClick = { edit = null; scope.launch(Dispatchers.IO) { Vocab.editCard(c.id, c.fr, c.de, c.ex, true) } }) { Text("Kartı sil", color = C.bad) }
                }
            },
            confirmButton = {
                TextButton(enabled = fr.isNotBlank() && de.isNotBlank(), onClick = {
                    edit = null
                    scope.launch(Dispatchers.IO) { Vocab.editCard(c.id, fr, de, ex.ifBlank { null }, false) }
                }) { Text("Kaydet") }
            },
            dismissButton = { TextButton(onClick = { edit = null }) { Text("Vazgeç") } },
        )
    }
}

/** Telefonun konuşma motoru (internetsiz çalışır) */
class Tts(ctx: android.content.Context) {
    private var ready = false
    private val tts = TextToSpeech(ctx) { ready = it == TextToSpeech.SUCCESS }
    fun say(text: String, locale: Locale) {
        if (!ready) return
        tts.language = locale
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "vocab")
    }
    fun close() = runCatching { tts.stop(); tts.shutdown() }
}

@Composable
fun rememberTts(): Tts {
    val ctx = LocalContext.current
    val t = remember { Tts(ctx) }
    DisposableEffect(Unit) { onDispose { t.close() } }
    return t
}


/** 📖 Dersler: ders listesi */
@Composable
fun LessonsScreen(open: (Screen) -> Unit) {
    data class L(val code: String, val icon: String, val name: String, val page: String, val lang: String?)
    val lessons = listOf(
        L("fr", "🇫🇷", "Fransızca", "home", "fr"),
        L("math", "➗", "Matematik", "path:math", null),
        L("en", "🇬🇧", "İngilizce", "home", "en"),
    ) + SUBJECTS.map { L(it.code, it.icon, it.name, "path:${it.code}", null) }
    val subjAll by SubjectItems.state.collectAsState()
    val mathAll by MathItems.state.collectAsState()
    LaunchedEffect(Unit) {
        MathItems.cached(); SUBJECTS.forEach { SubjectItems.cached(it.code) }
        withContext(Dispatchers.IO) { runCatching { MathItems.load() }; SUBJECTS.forEach { runCatching { SubjectItems.load(it.code) } } }
    }
    fun decks(code: String): List<app.orbit.data.MDeck>? = (if (code == "math") mathAll else subjAll[code])?.filter { d -> d.items.any { it.type !in LEARN_METHODS } }
    fun go(l: L) { l.lang?.let { Vocab.switchLang(it) }; StudyState.page.value = l.page; StudyState.run.value = null; open(Screen.VOCAB) }
    // devam: yıldızı olmayan ilk konu
    val next = lessons.firstNotNullOfOrNull { l -> decks(l.code)?.firstOrNull { it.stars == 0 }?.let { l to it } }
    if (next != null) {
        val (l, d) = next
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0xFF2B3566)).clickable { go(l) }.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(16.dp)).background(Lx.color(l.code)), contentAlignment = Alignment.Center) { Text("▶", color = Lx.ink, fontSize = 16.sp) }
            Text("${l.name} · ${shortDeckName(d.name, d.book)}", color = C.text, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text("→", color = Color(0xFFC9D8FF), fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }
    }
    Text("Tüm dersler", color = C.text, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(top = 4.dp))
    for (row in lessons.chunked(2)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            for (l in row) {
                val ds = decks(l.code)
                val has = l.lang != null || ds == null || ds.isNotEmpty()
                val prog = ds?.takeIf { it.isNotEmpty() }?.let { list -> list.count { it.stars > 0 }.toFloat() / list.size }
                LxTile(l.icon, l.name, Lx.color(l.code), prog, has, Modifier.weight(1f)) { go(l) }
            }
            if (row.size == 1) Spacer(Modifier.weight(1f))
        }
    }
}

/** Çalışma ekranı durumu: ekran düzeni değişse de (sabit / kayan) kaybolmaz */
object StudyState {
    val page = mutableStateOf("home")
    val run = mutableStateOf<VRun?>(null)
}
