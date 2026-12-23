package app.orbit.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.Api
import app.orbit.data.VQ
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Bu oturumda bildirilen sorular (bayrak dolu görünür) */
private val reported = mutableStateMapOf<String, Boolean>()

/** Sorunun hangi kayda ait olduğu: (id, tür) — study | card | sent */
private fun target(q: VQ): Pair<String, String>? = when {
    q.item != null -> q.item to "study"
    q.card != null -> q.card.id to "card"
    q.sent != null -> q.sent.id to "sent"
    else -> null
}

private fun label(q: VQ): String {
    q.data?.let { d ->
        val ref = runCatching { mathRefLabel(d) }.getOrDefault("")
        val text = d.optString("q").ifBlank { d.optString("prompt") }.replace("\n", " ").take(120)
        return listOf(ref, text).filter { it.isNotBlank() }.joinToString(" · ")
    }
    q.card?.let { return "${it.fr} — ${it.de}" }
    q.sent?.let { return "${it.fr} — ${it.de}" }
    return ""
}

private val REASONS = listOf("wrong_answer" to "Cevap yanlış", "options" to "Şık eksik/yanlış", "image" to "Resim yok/bozuk", "text" to "Soru hatalı", "other" to "Diğer")

/** Sorunun sağ üst köşesindeki küçük bildirme bayrağı */
@Composable
fun ReportFlag(q: VQ, modifier: Modifier = Modifier) {
    val t = target(q) ?: return
    var open by remember(t.first) { mutableStateOf(false) }
    val done = reported[t.first] == true
    Box(modifier.size(32.dp).clip(CircleShape).background(if (done) C.warn.copy(alpha = 0.25f) else C.surface2)
        .border(1.dp, if (done) C.warn else C.line, CircleShape).clickable { open = true }, contentAlignment = Alignment.Center) {
        Text("⚑", color = if (done) C.warn else C.muted, fontSize = 15.sp)
    }
    if (open) ReportDialog(q, t) { open = false }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReportDialog(q: VQ, t: Pair<String, String>, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var reason by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!busy) onClose() },
        title = { Text("Soruda hata mı var?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    REASONS.forEach { (k, name) ->
                        val sel = reason == k
                        Text(name, color = if (sel) C.text else C.muted, fontSize = 13.sp,
                            modifier = Modifier.clip(RoundedCornerShape(14.dp)).background(if (sel) C.accent.copy(alpha = 0.35f) else C.surface2)
                                .border(1.dp, if (sel) C.accent else C.line, RoundedCornerShape(14.dp))
                                .clickable { reason = k; error = "" }.padding(horizontal = 10.dp, vertical = 6.dp))
                    }
                }
                OutlinedTextField(note, { note = it.take(500); error = "" }, label = { Text("Ne yanlış? Yaz…") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                if (error.isNotBlank()) Text(error, color = C.bad, fontSize = 12.sp)
            }
        },
        dismissButton = { TextButton(onClick = onClose, enabled = !busy) { Text("İptal") } },
        confirmButton = {
            TextButton(enabled = !busy, onClick = {
                if (reason.isEmpty() && note.isBlank()) { error = "Bir sebep seç ya da yaz."; return@TextButton }
                busy = true
                scope.launch {
                    val ok = withContext(Dispatchers.IO) {
                        runCatching {
                            Api.rpc("device_report_item", JSONObject().put("p_item", t.first).put("p_kind", t.second)
                                .put("p_reason", reason.ifEmpty { "other" }).put("p_note", note.trim()).put("p_label", label(q)))
                        }.isSuccess
                    }
                    busy = false
                    if (ok) { reported[t.first] = true; onClose() } else error = "Gönderilemedi. İnternet bağlantısını kontrol et."
                }
            }) { Text(if (busy) "Gönderiliyor…" else "Gönder") }
        },
    )
}
