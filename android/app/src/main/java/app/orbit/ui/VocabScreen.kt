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
import app.orbit.data.VResult
import app.orbit.data.VState
import app.orbit.data.Vocab
import app.orbit.engine.SecRule
import app.orbit.service.Live
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.abs

/** 📚 Kelime kartları: desteler, çalışma (kaydır: sağ biliyorum, sol bilmiyorum), ekleme, ayarlar */
@Composable
fun VocabScreen() {
    val scope = rememberCoroutineScope()
    val state by Vocab.state.collectAsState()
    val live by Live.state.collectAsState()
    var note by remember { mutableStateOf<String?>(null) }
    var page by remember { mutableStateOf("home") } // home | study | study:<deck> | deck:<id>
    LaunchedEffect(Unit) {
        Vocab.cached()
        note = withContext(Dispatchers.IO) { Vocab.load() }
    }
    val s = state
    if (s == null) {
        Card { Column(Modifier.padding(16.dp)) { Title("📚 Kelime kartları"); Muted(note ?: "Yükleniyor…") } }
        return
    }
    // Kapalı saatte: ebeveyn izin vermediyse kapalı
    val closedNow = live.snapshot?.section?.section?.defaultRule == SecRule.BLOCKED
    if (closedNow && !s.settings.allowClosed) {
        Card { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Title("📚 Kelime kartları")
            Muted("Kelime kartları kapalı saatlerde kullanılamıyor (ebeveyn ayarı).")
        } }
        return
    }
    var plan by remember { mutableStateOf<VPlan?>(null) }
    val p = plan
    when {
        p != null -> key(p) {
            val done = { plan = null }
            val again = { cards: List<VCard> -> plan = p.copy(cards = cards.shuffled(), id = System.nanoTime()) }
            when (p.method) {
                "write" -> WriteSession(s, p, done, again)
                "quiz" -> QuizSession(s, p, done, again)
                else -> StudySession(s, p, done)
            }
        }
        page.startsWith("deck:") -> {
            val d = s.decks.firstOrNull { it.id == page.removePrefix("deck:") }
            if (d == null) page = "home" else DeckDetail(s, d, onBack = { page = "home" }, onStudy = {
                val (m, dir, _) = Vocab.lastPick()
                plan = VPlan(m, dir, d.cards.shuffled())
            })
        }
        else -> VocabHome(s, note, onStart = { plan = it }, onDeck = { page = "deck:$it" }, onReload = { scope.launch { note = withContext(Dispatchers.IO) { Vocab.load() } } })
    }
}

/** Bir çalışma: yöntem (flip | write | quiz), yön (fr_de | de_fr | mixed), kartlar */
data class VPlan(val method: String, val dir: String, val cards: List<VCard>, val id: Long = System.nanoTime())

/** Çalışma şekilleri: yenileri buraya eklenir */
private val METHODS = listOf(
    Triple("flip", "🃏 Kart çevir", "Kartı çevir, biliyor musun?"),
    Triple("write", "✍️ Yazarak", "Kelime verilir, karşılığını yaz"),
    Triple("quiz", "✅ Test", "4 seçenekten doğruyu seç"),
)
private val DIRS = listOf("de_fr" to "🇩🇪 → 🇫🇷", "fr_de" to "🇫🇷 → 🇩🇪", "mixed" to "🔀 Karışık")

@Composable
private fun Pick(label: String, on: Boolean, modifier: Modifier = Modifier, sub: String? = null, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background(if (on) C.accent.copy(alpha = 0.25f) else C.surface2)
            .border(2.dp, if (on) C.accent else C.line, RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(label, color = C.text, fontSize = 15.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center)
        sub?.let { Text(it, color = C.muted, fontSize = 11.sp, textAlign = TextAlign.Center) }
    }
}

/** Kartın soru dili: true = Fransızca gösterilir (cevap Almanca) */
private fun frFrontMap(cards: List<VCard>, dir: String) = cards.associate { it.id to when (dir) { "de_fr" -> false; "mixed" -> Math.random() < 0.5; else -> true } }

private fun counts(cards: List<VCard>) = Triple(cards.count { it.isNew }, cards.count { !it.isNew && !it.learned }, cards.count { it.learned })

@Composable
private fun VocabHome(s: VState, note: String?, onStart: (VPlan) -> Unit, onDeck: (String) -> Unit, onReload: () -> Unit) {
    val scope = rememberCoroutineScope()
    var newDeck by remember { mutableStateOf(false) }
    var settings by remember { mutableStateOf(false) }
    val last = remember { Vocab.lastPick() }
    var method by remember { mutableStateOf(last.first) }
    var dir by remember { mutableStateOf(last.second) }
    var count by remember { mutableIntStateOf(last.third) }
    var src by remember { mutableStateOf("today") } // today | <deckId>
    var quizMode by remember { mutableStateOf("auto") } // auto | pick
    var picking by remember { mutableStateOf(false) }
    val picked = remember { mutableStateMapOf<String, Boolean>() }
    val today = remember(s) { Vocab.buildSession(s) }
    val srcCards = if (src == "today") today else s.decks.firstOrNull { it.id == src }?.cards.orEmpty()
    val cards = when {
        method == "quiz" && quizMode == "pick" -> srcCards.filter { picked[it.id] == true }
        method == "quiz" -> Vocab.quizPick(srcCards, if (count == 0) srcCards.size else count)
        count == 0 || src == "today" && count >= srcCards.size -> srcCards.shuffled()
        else -> srcCards.shuffled().take(count)
    }
    val quizTooFew = method == "quiz" && (s.decks.flatMap { it.cards }.distinctBy { it.fr }.size < 4 || (quizMode == "pick" && cards.size < 4))
    Card {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Title("📚 Kelime kartları")
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { settings = true }) { Text("⚙ Ayarlar") }
            }
            Text("Bugün ${s.doneToday} / ${s.settings.dailyGoal} kart", color = C.text, fontSize = 15.sp)
            LinearProgressIndicator(progress = { (s.doneToday.toFloat() / s.settings.dailyGoal.coerceAtLeast(1)).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth(), color = C.good)
            note?.let { Muted(it, 12) }

            Muted("Çalışma şekli", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((k, l, sub) in METHODS) Pick(l, method == k, Modifier.weight(1f), sub) { method = k }
            }
            Muted("Yön", 13)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((k, l) in DIRS) Pick(l, dir == k, Modifier.weight(1f)) { dir = k }
            }
            Muted(when (dir) { "de_fr" -> "Almancası verilir, Fransızcasını bulursun"; "fr_de" -> "Fransızcası verilir, Almancasını bulursun"; else -> "Bazen Almanca, bazen Fransızca sorulur" }, 12)
            if (method == "quiz") {
                Muted("Test", 13)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Pick("⚡ Otomatik", quizMode == "auto", Modifier.weight(1f), "Orbit seçer") { quizMode = "auto" }
                    Pick("☑️ Ben seçeyim", quizMode == "pick", Modifier.weight(1f), if (quizMode == "pick") "${cards.size} kelime" else "Kelimeleri seç") { quizMode = "pick"; picking = true }
                }
            }
            Muted("Hangi kartlar", 13)
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pick("📅 Bugün sıradakiler", src == "today", sub = "${today.size} kart") { src = "today"; picked.clear() }
                for (d in s.decks.filter { it.study && it.cards.isNotEmpty() }) Pick(d.name, src == d.id, sub = "${d.cards.size} kart") { src = d.id; picked.clear() }
            }
            if (!(method == "quiz" && quizMode == "pick")) {
                Muted(if (method == "quiz") "Kaç soru" else "Kaç kart", 13)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (n in listOf(10, 20, 30, 0)) Pick(if (n == 0) "Hepsi" else "$n", count == n, Modifier.weight(1f)) { count = n }
                }
            }
            val mName = METHODS.firstOrNull { it.first == method }?.second ?: ""
            val dName = DIRS.firstOrNull { it.first == dir }?.second ?: ""
            Button(
                enabled = cards.isNotEmpty() && !quizTooFew,
                onClick = { Vocab.savePick(method, dir, count); onStart(VPlan(method, dir, cards)) },
                modifier = Modifier.fillMaxWidth().height(54.dp),
                colors = ButtonDefaults.buttonColors(containerColor = C.accent),
            ) { Text("▶ Başla (${cards.size} ${if (method == "quiz") "soru" else "kart"} · $mName · $dName)", fontSize = 15.sp, textAlign = TextAlign.Center) }
            when {
                quizTooFew -> Muted("Test için en az 4 farklı kelime gerekli.", 12)
                cards.isEmpty() && src == "today" -> Muted(if (s.decks.none { it.study }) "Çalışmak için aşağıdan bir desteyi çalışma alanına ekle ya da yeni deste oluştur." else "Bugün tekrar edilecek kart yok 🎉 Yukarıdan bir deste seçip çalışabilirsin.", 12)
            }
        }
    }
    if (picking) {
        AlertDialog(
            onDismissRequest = { picking = false },
            title = { Text("Test kelimeleri") },
            text = {
                Column(Modifier.height(420.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row {
                        TextButton(onClick = { srcCards.forEach { picked[it.id] = true } }) { Text("Hepsini seç") }
                        TextButton(onClick = { picked.clear() }) { Text("Hiçbirini") }
                    }
                    if (srcCards.isEmpty()) Muted("Bu listede kart yok; yukarıdan bir deste seç.", 12)
                    for (c in srcCards.sortedBy { it.fr.lowercase() }) {
                        Row(Modifier.fillMaxWidth().clickable { picked[c.id] = picked[c.id] != true }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(if (picked[c.id] == true) "☑" else "☐", color = C.accent, fontSize = 20.sp)
                            Text("  ${c.de} – ${c.fr}", color = C.text, fontSize = 15.sp)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picking = false }) { Text("Tamam (${srcCards.count { picked[it.id] == true }})") } },
        )
    }
    val mine = s.decks.filter { it.study }
    val others = s.decks.filter { !it.study }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Title("Çalışma alanım")
        Spacer(Modifier.weight(1f))
        TextButton(onClick = { newDeck = true }) { Text("+ Yeni deste") }
    }
    if (mine.isEmpty()) Muted("Henüz deste yok.")
    for (d in mine) DeckRow(d) { onDeck(d.id) }
    if (others.isNotEmpty()) {
        Title("Diğer desteler")
        Muted("Kardeşinin ya da ebeveyninin eklediği desteler. Girip \"Çalışmama ekle\" diyebilirsin.", 12)
        for (d in others) DeckRow(d) { onDeck(d.id) }
    }
    if (newDeck) {
        var name by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { newDeck = false },
            title = { Text("Yeni deste") },
            text = { OutlinedTextField(name, { name = it }, label = { Text("Ad (ör. Unité 3)") }, singleLine = true) },
            confirmButton = {
                TextButton(enabled = name.isNotBlank(), onClick = {
                    newDeck = false
                    scope.launch { val id = withContext(Dispatchers.IO) { Vocab.addDeck(name) }; if (id != null) onDeck(id) }
                }) { Text("Oluştur") }
            },
            dismissButton = { TextButton(onClick = { newDeck = false }) { Text("Vazgeç") } },
        )
    }
    if (settings) VocabSettingsDialog(s) { settings = false }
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
private fun rememberTts(): Tts {
    val ctx = LocalContext.current
    val t = remember { Tts(ctx) }
    DisposableEffect(Unit) { onDispose { t.close() } }
    return t
}

/** Çalışma: kart çevirme (dokun), sağa kaydır = biliyorum, sola = bilmiyorum (birkaç kart sonra tekrar gelir) */
@Composable
private fun StudySession(s: VState, plan: VPlan, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    val tts = rememberTts()
    val density = LocalDensity.current
    val queue = remember { mutableStateListOf<VCard>().apply { addAll(plan.cards) } }
    val total = remember { queue.size }
    val first = remember { mutableStateMapOf<String, Boolean>() }
    val asked = remember { mutableStateMapOf<String, Int>() }
    // Karışık modda her kartın ön yüz dili sabit kalsın
    val frFront = remember { frFrontMap(queue, plan.dir) }
    val started = remember { System.currentTimeMillis() }
    var flipped by remember { mutableStateOf(false) }
    var summary by remember { mutableStateOf<org.json.JSONObject?>(null) }
    var finished by remember { mutableStateOf(false) }
    val offset = remember { Animatable(0f) }
    val limit = with(density) { 110.dp.toPx() }

    fun finish() {
        if (finished) return
        finished = true
        val results = first.map { (id, k) -> VResult(id, k, asked[id] ?: 1) }
        scope.launch {
            summary = withContext(Dispatchers.IO) { Vocab.finishSession(started, ((System.currentTimeMillis() - started) / 1000).toInt(), results, "flip", plan.dir) }
                ?: org.json.JSONObject().put("offline", true)
        }
    }

    fun answer(known: Boolean) {
        val c = queue.firstOrNull() ?: return
        if (c.id !in first) first[c.id] = known
        asked[c.id] = (asked[c.id] ?: 0) + 1
        queue.removeAt(0)
        if (!known) queue.add(minOf(3, queue.size), c)
        flipped = false
        if (queue.isEmpty()) finish()
    }

    if (queue.isEmpty() || finished) {
        val known = first.values.count { it }
        val unknown = first.size - known
        Card {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (first.isEmpty()) "Çalışılacak kart yok" else "🎉 Çalışma bitti", color = C.text, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                if (first.isNotEmpty()) {
                    Text("✓ $known biliyorum · ✗ $unknown tekrar edilecek", color = C.text, fontSize = 16.sp)
                    val sm = summary
                    when {
                        sm == null -> Muted("Kaydediliyor…")
                        sm.optBoolean("offline") -> Muted("İnternet yok; sonuç sonra gönderilecek.")
                        else -> Muted("Bugün toplam ${sm.optInt("done_today")} kart çalıştın.")
                    }
                }
                Button(onClick = onDone, colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("Tamam") }
            }
        }
        return
    }

    val c = queue.first()
    val front = if (frFront[c.id] != false) c.fr else c.de
    val back = if (frFront[c.id] != false) c.de else c.fr
    val frontLoc = if (frFront[c.id] != false) Locale.FRENCH else Locale.GERMAN
    // Her kart için ayrı dönme: yeni kart hep ön yüzüyle başlar (önceden geri dönme animasyonu sırasında
    // yeni kartın arka yüzü — cevabı — bir an görünüyordu)
    val rotAnim = remember(c.id) { Animatable(0f) }
    LaunchedEffect(c.id, flipped) { rotAnim.animateTo(if (flipped) 180f else 0f, tween(300)) }
    val rot = rotAnim.value

    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = { if (first.isEmpty()) onDone() else finish() }) { Text("‹ Bitir") }
        Spacer(Modifier.weight(1f))
        Muted("${first.size} / $total · kalan ${queue.size}", 13)
    }
    LinearProgressIndicator(progress = { first.size.toFloat() / total.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth(), color = C.accent)
    Box(
        Modifier.fillMaxWidth().height(320.dp)
            .graphicsLayer { translationX = offset.value; rotationZ = offset.value / 40f }
            .pointerInput(c.id) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        val v = offset.value
                        scope.launch {
                            if (abs(v) > limit) {
                                offset.animateTo(if (v > 0) limit * 4 else -limit * 4, tween(150))
                                answer(v > 0)
                                offset.snapTo(0f)
                            } else offset.animateTo(0f, tween(150))
                        }
                    },
                ) { _, d -> scope.launch { offset.snapTo(offset.value + d) } }
            }
            .clip(RoundedCornerShape(22.dp))
            .background(
                when {
                    offset.value > limit / 2 -> C.good.copy(alpha = 0.35f)
                    offset.value < -limit / 2 -> C.bad.copy(alpha = 0.35f)
                    else -> C.surface2
                }
            )
            .border(2.dp, if (flipped) C.accent else C.line, RoundedCornerShape(22.dp))
            .clickable { flipped = !flipped }
            .graphicsLayer { rotationY = rot; cameraDistance = 12 * density.density },
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.padding(20.dp).graphicsLayer { rotationY = if (rot > 90f) 180f else 0f },
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (rot <= 90f) {
                Muted(if (frontLoc == Locale.FRENCH) "🇫🇷 Fransızca" else "🇩🇪 Almanca", 13)
                Text(front, color = C.text, fontSize = 32.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Muted("Çevirmek için dokun", 12)
            } else {
                Muted(if (frontLoc == Locale.FRENCH) "🇩🇪 Almanca" else "🇫🇷 Fransızca", 13)
                Text(back, color = C.text, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Text(front, color = C.muted, fontSize = 16.sp, textAlign = TextAlign.Center)
                c.ex?.let { Text(it, color = C.muted, fontSize = 14.sp, textAlign = TextAlign.Center) }
            }
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Button(onClick = { answer(false) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.bad)) { Text("✗ Bilmiyorum") }
        TextButton(onClick = { tts.say(if (rot <= 90f) front else back, if (rot <= 90f) frontLoc else if (frontLoc == Locale.FRENCH) Locale.GERMAN else Locale.FRENCH) }, modifier = Modifier.width(56.dp)) { Text("🔊", fontSize = 22.sp) }
        Button(onClick = { answer(true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.good)) { Text("✓ Biliyorum") }
    }
    Muted("Sağa kaydır: biliyorum · Sola kaydır: bilmiyorum (birkaç kart sonra tekrar gelir)", 12)
}

/** Çalışma sonu (yazarak / test): puan, yanlışlar, "yanlışları tekrar çalış" */
@Composable
private fun SessionEnd(
    method: String, cards: List<VCard>, first: Map<String, Boolean>, frFront: Map<String, Boolean>, summary: org.json.JSONObject?,
    onDone: () -> Unit, onAgain: (List<VCard>) -> Unit,
) {
    val known = first.values.count { it }
    val wrong = cards.filter { first[it.id] == false }
    Card {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(if (first.isEmpty()) "Çalışılacak kart yok" else "🎉 Bitti", color = C.text, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            if (first.isNotEmpty()) {
                if (method == "quiz") Text("$known / ${first.size} (%${known * 100 / first.size.coerceAtLeast(1)})", color = C.text, fontSize = 28.sp, fontWeight = FontWeight.Bold)
                Text("✓ $known doğru · ✗ ${wrong.size} tekrar edilecek", color = C.text, fontSize = 16.sp)
                when {
                    summary == null -> Muted("Kaydediliyor…")
                    summary.optBoolean("offline") -> Muted("İnternet yok; sonuç sonra gönderilecek.")
                    else -> Muted("Bugün toplam ${summary.optInt("done_today")} kart çalıştın.")
                }
                if (wrong.isNotEmpty()) {
                    Muted("Yanlışlar", 13)
                    for (c in wrong) Text(if (frFront[c.id] != false) "${c.fr} → ${c.de}" else "${c.de} → ${c.fr}", color = C.text, fontSize = 15.sp)
                    Button(onClick = { onAgain(wrong) }, colors = ButtonDefaults.buttonColors(containerColor = C.warn)) { Text("↻ Yanlışları tekrar çalış") }
                }
            }
            Button(onClick = onDone, colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("Tamam") }
        }
    }
}

/** Ortak: çalışma sonucunu kaydet */
private fun saveResults(scope: kotlinx.coroutines.CoroutineScope, started: Long, first: Map<String, Boolean>, asked: Map<String, Int>, method: String, dir: String, set: (org.json.JSONObject) -> Unit) {
    val results = first.map { (id, k) -> VResult(id, k, asked[id] ?: 1) }
    scope.launch {
        set(withContext(Dispatchers.IO) { Vocab.finishSession(started, ((System.currentTimeMillis() - started) / 1000).toInt(), results, method, dir) }
            ?: org.json.JSONObject().put("offline", true))
    }
}

/** ✍️ Yazarak çalış: kelime verilir, karşılığı yazılır. Yanlış bilinen kelime birkaç kelime sonra tekrar sorulur. */
@Composable
private fun WriteSession(s: VState, plan: VPlan, onDone: () -> Unit, onAgain: (List<VCard>) -> Unit) {
    val scope = rememberCoroutineScope()
    val tts = rememberTts()
    val queue = remember { mutableStateListOf<VCard>().apply { addAll(plan.cards) } }
    val total = remember { queue.size }
    val first = remember { mutableStateMapOf<String, Boolean>() }
    val asked = remember { mutableStateMapOf<String, Int>() }
    val frFront = remember { frFrontMap(queue, plan.dir) }
    val started = remember { System.currentTimeMillis() }
    var input by remember { mutableStateOf(TextFieldValue("")) }
    var result by remember { mutableStateOf<Vocab.Check?>(null) }
    var summary by remember { mutableStateOf<org.json.JSONObject?>(null) }
    var finished by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }

    fun finish() { if (!finished) { finished = true; saveResults(scope, started, first, asked, "write", plan.dir) { summary = it } } }
    fun next() {
        val c = queue.firstOrNull() ?: return
        val ok = result?.grade == Vocab.Grade.OK || result?.grade == Vocab.Grade.NEAR
        queue.removeAt(0)
        if (!ok) queue.add(minOf(3, queue.size), c)
        result = null
        input = TextFieldValue("")
        if (queue.isEmpty()) finish()
    }

    if (queue.isEmpty() || finished) { SessionEnd("write", plan.cards, first, frFront, summary, onDone, onAgain); return }
    val c = queue.first()
    val askFr = frFront[c.id] != false // soru Fransızca → cevap Almanca
    val question = if (askFr) c.fr else c.de
    val expected = if (askFr) c.de else c.fr
    val answerLoc = if (askFr) Locale.GERMAN else Locale.FRENCH
    fun submit(giveUp: Boolean = false) {
        if (result != null) { next(); return }
        val r = if (giveUp) Vocab.Check(Vocab.Grade.WRONG, null) else Vocab.check(input.text, expected)
        result = r
        val ok = r.grade == Vocab.Grade.OK || r.grade == Vocab.Grade.NEAR
        if (c.id !in first) first[c.id] = ok
        asked[c.id] = (asked[c.id] ?: 0) + 1
        if (ok) tts.say(expected, answerLoc)
        if (r.grade == Vocab.Grade.OK) scope.launch { delay(900); if (result === r) next() }
    }
    LaunchedEffect(c.id, asked[c.id]) { runCatching { focus.requestFocus() } }

    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = { if (first.isEmpty()) onDone() else finish() }) { Text("‹ Bitir") }
        Spacer(Modifier.weight(1f))
        Muted("${first.size} / $total · kalan ${queue.size}", 13)
    }
    LinearProgressIndicator(progress = { first.size.toFloat() / total.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth(), color = C.accent)
    Card {
        Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Muted(if (askFr) "🇫🇷 Fransızca" else "🇩🇪 Almanca", 13)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(question, color = C.text, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                TextButton(onClick = { tts.say(question, if (askFr) Locale.FRENCH else Locale.GERMAN) }) { Text("🔊", fontSize = 20.sp) }
            }
            Muted(if (askFr) "Almancasını yaz" else "Fransızcasını yaz", 13)
        }
    }
    val r = result
    OutlinedTextField(
        input, { if (result == null) input = it },
        modifier = Modifier.fillMaxWidth().focusRequester(focus),
        singleLine = true, label = { Text(if (askFr) "🇩🇪 Almanca" else "🇫🇷 Fransızca") },
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { submit() }),
    )
    // Almanca klavyede zor yazılan harfler: imlecin olduğu yere eklenir
    if (r == null) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        for (ch in if (askFr) listOf("ä", "ö", "ü", "ß") else listOf("é", "è", "ê", "à", "â", "ç", "ô", "û", "î", "ï", "ë", "ù", "œ", "’")) {
            Box(Modifier.clip(RoundedCornerShape(8.dp)).background(C.surface2).clickable {
                val t = input.text; val a = input.selection.start.coerceIn(0, t.length); val b = input.selection.end.coerceIn(0, t.length)
                input = TextFieldValue(t.substring(0, a) + ch + t.substring(b), TextRange(a + ch.length))
            }.padding(horizontal = 12.dp, vertical = 8.dp)) { Text(ch, color = C.text, fontSize = 18.sp) }
        }
    }
    if (r != null) Card {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            when (r.grade) {
                Vocab.Grade.OK -> Text("✓ Doğru! $expected", color = C.good, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Vocab.Grade.NEAR -> { Text("≈ ${r.note}", color = C.warn, fontSize = 17.sp, fontWeight = FontWeight.Bold) }
                else -> {
                    Text("✗ " + (r.note ?: "Yanlış"), color = C.bad, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    if (input.text.isNotBlank()) Text("Senin cevabın: ${input.text}", color = C.muted, fontSize = 14.sp)
                    Text("Doğrusu: $expected", color = C.text, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Muted("Bu kelime birazdan tekrar sorulacak.", 12)
                }
            }
            c.ex?.let { Muted(it, 13) }
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (r == null) {
            Button(onClick = { submit(giveUp = true) }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.surface2)) { Text("Bilmiyorum, göster", color = C.text) }
            Button(enabled = input.text.isNotBlank(), onClick = { submit() }, modifier = Modifier.weight(1f).height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("Kontrol et") }
        } else Button(onClick = { next() }, modifier = Modifier.fillMaxWidth().height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("Devam ›") }
    }
}

/** ✅ Test: kelime verilir, 4 seçenekten doğrusu seçilir */
@Composable
private fun QuizSession(s: VState, plan: VPlan, onDone: () -> Unit, onAgain: (List<VCard>) -> Unit) {
    val scope = rememberCoroutineScope()
    val tts = rememberTts()
    val cards = plan.cards
    val frFront = remember { frFrontMap(cards, plan.dir) }
    var idx by remember { mutableIntStateOf(0) }
    val first = remember { mutableStateMapOf<String, Boolean>() }
    val started = remember { System.currentTimeMillis() }
    var chosen by remember { mutableStateOf<String?>(null) }
    var summary by remember { mutableStateOf<org.json.JSONObject?>(null) }
    var finished by remember { mutableStateOf(false) }

    fun finish() { if (!finished) { finished = true; saveResults(scope, started, first, emptyMap(), "quiz", plan.dir) { summary = it } } }
    fun next() { chosen = null; if (idx + 1 >= cards.size) finish() else idx++ }

    if (idx >= cards.size || finished) { SessionEnd("quiz", cards, first, frFront, summary, onDone, onAgain); return }
    val c = cards[idx]
    val askFr = frFront[c.id] != false
    val question = if (askFr) c.fr else c.de
    val right = if (askFr) c.de else c.fr
    val options = remember(c.id) { Vocab.options(s, c, answerFr = !askFr) }

    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = { if (first.isEmpty()) onDone() else finish() }) { Text("‹ Bitir") }
        Spacer(Modifier.weight(1f))
        Muted("${idx + 1} / ${cards.size} · ✓ ${first.values.count { it }}", 13)
    }
    LinearProgressIndicator(progress = { idx.toFloat() / cards.size.coerceAtLeast(1) }, modifier = Modifier.fillMaxWidth(), color = C.accent)
    Card {
        Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Muted(if (askFr) "🇫🇷 Fransızca" else "🇩🇪 Almanca", 13)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(question, color = C.text, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                TextButton(onClick = { tts.say(question, if (askFr) Locale.FRENCH else Locale.GERMAN) }) { Text("🔊", fontSize = 20.sp) }
            }
            Muted(if (askFr) "Almancası hangisi?" else "Fransızcası hangisi?", 13)
        }
    }
    for (o in options) {
        val isRight = Vocab.norm(o) == Vocab.norm(right)
        val bg = when {
            chosen == null -> C.surface2
            isRight -> C.good.copy(alpha = 0.45f)
            o == chosen -> C.bad.copy(alpha = 0.45f)
            else -> C.surface2
        }
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(bg)
                .border(2.dp, if (chosen != null && isRight) C.good else C.line, RoundedCornerShape(14.dp))
                .clickable(enabled = chosen == null) {
                    chosen = o
                    if (c.id !in first) first[c.id] = isRight
                    if (isRight) { tts.say(right, if (askFr) Locale.GERMAN else Locale.FRENCH); scope.launch { delay(700); if (chosen == o) next() } }
                }
                .padding(vertical = 16.dp, horizontal = 14.dp),
            contentAlignment = Alignment.Center,
        ) { Text(o, color = C.text, fontSize = 19.sp, textAlign = TextAlign.Center) }
    }
    if (chosen != null && Vocab.norm(chosen!!) != Vocab.norm(right)) {
        Text("Doğrusu: $right", color = C.text, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Button(onClick = { next() }, modifier = Modifier.fillMaxWidth().height(52.dp), colors = ButtonDefaults.buttonColors(containerColor = C.accent)) { Text("Devam ›") }
    }
}
