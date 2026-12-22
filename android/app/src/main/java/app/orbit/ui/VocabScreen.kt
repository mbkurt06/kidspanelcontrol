package app.orbit.ui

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
    var page by remember { mutableStateOf("home") } // home | unit:<id> | deck:<id>
    var run by remember { mutableStateOf<VRun?>(null) }
    var testErr by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        Vocab.cached()
        note = withContext(Dispatchers.IO) { Vocab.load() }
    }
    fun startTest(runId: String) {
        testErr = "Test hazırlanıyor…"
        scope.launch {
            withContext(Dispatchers.IO) { Vocab.startTest(runId) }
                .onSuccess { t -> testErr = null; run = VRun(t.items, "test", "mixed", emptyList(), t.name.ifBlank { t.title }, test = t) }
                .onFailure { e ->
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
    LaunchedEffect(openRun) { openRun?.let { Vocab.openRun.value = null; startTest(it) } }
    val s = state
    if (s == null) {
        Card { Column(Modifier.padding(16.dp)) { Title("🇫🇷 Fransızca"); Muted(note ?: "Yükleniyor…") } }
        return
    }
    val closedNow = live.snapshot?.section?.section?.defaultRule == SecRule.BLOCKED
    if (closedNow && !s.settings.allowClosed && run?.test == null) {
        Card { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Title("🇫🇷 Fransızca")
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
        else -> VocabHome(s, note, testErr, onTest = { startTest(it) }, onUnit = { page = "unit:$it" }, onStart = { run = it })
    }
}

@Composable
private fun Pick(label: String, on: Boolean, modifier: Modifier = Modifier, sub: String? = null, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background(if (on) C.accent.copy(alpha = 0.25f) else C.surface2)
            .border(2.dp, if (on) C.accent else C.line, RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(horizontal = 8.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(label, color = C.text, fontSize = 14.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center)
        sub?.let { Text(it, color = C.muted, fontSize = 11.sp, textAlign = TextAlign.Center) }
    }
}

private val DIRS = listOf("de_fr" to "🇩🇪 → 🇫🇷", "fr_de" to "🇫🇷 → 🇩🇪", "mixed" to "🔀 Karışık")

private fun counts(cards: List<VCard>) = Triple(cards.count { it.isNew }, cards.count { !it.isNew && !it.learned }, cards.count { it.learned })

private fun recentWrong(s: VState): Set<String> = s.recent.take(20).flatMap { it.wrong }.toSet()

@Composable
private fun VocabHome(s: VState, note: String?, testErr: String?, onTest: (String) -> Unit, onUnit: (String) -> Unit, onStart: (VRun) -> Unit) {
    val scope = rememberCoroutineScope()
    var newDeck by remember { mutableStateOf(false) }
    var settings by remember { mutableStateOf(false) }
    val live by Live.state.collectAsState()
    val tests = remember(live.lastSync) { Tasks.current().filter { it.test != null && it.open } }
    Card {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Title("🇫🇷 Fransızca")
                Spacer(Modifier.weight(1f))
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
                Text(tt.name.ifBlank { t.title }, color = C.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                Muted("${tt.questions} soru · en fazla ${tt.maxMinutes} dk · " + (if (tt.mode == "bar") "baraj %${tt.passPct}" else "her doğru süre kazandırır") + " · hak ${tt.left}/${tt.attempts}", 13)
                tt.last?.let { Muted("Son deneme: ${it.correct}/${it.questions}" + if (it.passed) "" else " (geçemedin)", 12) }
                Button(onClick = { onTest(t.runId) }, colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text(if (tt.pending) "▶ Teste devam et" else "▶ Teste başla") }
            }
        }
    }
    testErr?.let { Text(it, color = C.warn, fontSize = 14.sp) }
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
    Row(verticalAlignment = Alignment.CenterVertically) {
        Title("Kendi destelerim")
        Spacer(Modifier.weight(1f))
        TextButton(onClick = { newDeck = true }) { Text("+ Yeni deste") }
    }
    if (own.isEmpty()) Muted("Henüz deste yok.")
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
private fun StatBox(icon: String, text: String, modifier: Modifier, color: androidx.compose.ui.graphics.Color = C.text) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(C.surface2).padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(icon, fontSize = 14.sp)
        Text(text, color = color, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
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
                    Text(u, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    if (title.isNotBlank()) Muted(title, 13)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("$k / ${d.cards.size}", color = C.good, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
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
                Text(d.name, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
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
    Card {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Title("Kelime ekle")
            Muted("Her satıra bir kelime: Fransızca - Almanca\nÖrnek: le chat - die Katze", 12)
            OutlinedTextField(text, { text = it }, modifier = Modifier.fillMaxWidth().height(140.dp), placeholder = { Text("le chat - die Katze\nle chien - der Hund") })
            if (text.isNotBlank()) Muted("${parsed.size} kelime algılandı", 12)
            if (msg.isNotEmpty()) Text(msg, color = C.good, fontSize = 13.sp)
            Button(enabled = parsed.isNotEmpty() && !busy, onClick = {
                // Çift basmaya karşı: ekleme bitene kadar düğme kapalı, kutu hemen boşalır
                busy = true
                val list = parsed.map { Triple(it.first, it.second, null as String?) }
                val before = text
                text = ""
                msg = "Ekleniyor…"
                scope.launch {
                    val n = withContext(Dispatchers.IO) { Vocab.addCards(d.id, list) }
                    busy = false
                    if (n != null) msg = if (n < list.size) "$n kelime eklendi (${list.size - n} zaten vardı)" else "$n kelime eklendi"
                    else { text = before; msg = "Eklenemedi (internet?)" }
                }
            }) { Text(if (busy) "Ekleniyor…" else "Ekle") }
        }
    }
    Title("Kartlar")
    if (d.cards.any { it.mine }) Muted("Kendi eklediğin kartı silmek için 🗑, düzeltmek için karta dokun.", 12)
    for (c in d.cards.asReversed()) {
        Card(Modifier.clickable(enabled = c.mine) { edit = c }) {
            Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(c.fr, color = C.text, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text(c.de, color = C.muted, fontSize = 14.sp)
                    c.ex?.let { Text(it, color = C.muted, fontSize = 12.sp) }
                }
                Text(
                    when { c.isNew -> "yeni"; c.learned -> "✓ öğrenildi"; else -> "öğreniliyor" },
                    color = when { c.isNew -> C.muted; c.learned -> C.good; else -> C.warn }, fontSize = 12.sp,
                )
                TextButton(onClick = { tts.say(c.fr, Locale.FRENCH) }) { Text("🔊") }
                if (c.mine) TextButton(onClick = { askDelete = c }) { Text("🗑") }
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
                    OutlinedTextField(fr, { fr = it }, label = { Text("Fransızca") }, singleLine = true)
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

