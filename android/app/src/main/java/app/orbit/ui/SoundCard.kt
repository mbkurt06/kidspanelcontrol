package app.orbit.ui

import android.app.NotificationManager
import android.media.AudioManager
import android.os.UserManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/**
 * Ana ekranda küçük "Ses" düğmesi (dokununca alttan küçük panel): çocuk telefonu normal bir telefondaki gibi sessize, titreşime, rahatsız etmeye alır,
 * zil sesini ayarlar. Orbit bunu zorla geri almaz (panelde "Rahatsız etme açılabilsin mi" = Serbest iken).
 * Ebeveyn panelden durumu görür ve "Aramam çalsın" ile bir kez değiştirebilir.
 */
@Composable
fun SoundCard() {
    val ctx = LocalContext.current
    val am = remember { ctx.getSystemService(AudioManager::class.java) }
    val nm = remember { ctx.getSystemService(NotificationManager::class.java) }
    var ringer by remember { mutableIntStateOf(am.ringerMode) }
    var filter by remember { mutableIntStateOf(nm.currentInterruptionFilter) }
    var vol by remember { mutableIntStateOf(am.getStreamVolume(AudioManager.STREAM_RING)) }
    var err by remember { mutableStateOf<String?>(null) }
    val max = remember { am.getStreamMaxVolume(AudioManager.STREAM_RING).coerceAtLeast(1) }
    // Telefonun kendi düğmeleri / hızlı ayarlar ile değişince de kart güncel kalsın
    LaunchedEffect(Unit) {
        while (true) {
            ringer = am.ringerMode
            filter = nm.currentInterruptionFilter
            vol = am.getStreamVolume(AudioManager.STREAM_RING)
            delay(1000)
        }
    }
    val dndOn = filter != NotificationManager.INTERRUPTION_FILTER_ALL && filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN
    val dndLock = remember(ringer, filter) { app.orbit.device.PhoneSettings.desired().optString("dnd_lock", "free") }
    val volLocked = remember { runCatching { ctx.getSystemService(UserManager::class.java).hasUserRestriction(UserManager.DISALLOW_ADJUST_VOLUME) }.getOrDefault(false) }

    fun after() {
        ringer = am.ringerMode; filter = nm.currentInterruptionFilter; vol = am.getStreamVolume(AudioManager.STREAM_RING)
        app.orbit.device.PhoneSettings.reportSoon()
    }
    fun setRinger(m: Int) = runCatching {
        // Rahatsız etme "tam sessizlik"teyken zil değişmez; önce normale al
        if (m != AudioManager.RINGER_MODE_SILENT && dndOn && filter == NotificationManager.INTERRUPTION_FILTER_NONE && nm.isNotificationPolicyAccessGranted)
            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        am.ringerMode = m
        err = null
    }.onFailure { err = "Değiştirilemedi" }.also { after() }
    fun toggleDnd() = runCatching {
        if (!nm.isNotificationPolicyAccessGranted) { err = "Rahatsız etme izni yok (ebeveyn panelden açmalı)"; return@runCatching }
        nm.setInterruptionFilter(if (dndOn) NotificationManager.INTERRUPTION_FILTER_ALL else NotificationManager.INTERRUPTION_FILTER_PRIORITY)
        err = null
    }.onFailure { err = "Değiştirilemedi" }.also { after() }

    val (icon, label) = when {
        ringer == AudioManager.RINGER_MODE_SILENT -> "🔕" to "Sessiz"
        ringer == AudioManager.RINGER_MODE_VIBRATE -> "📳" to "Titreşim"
        dndOn -> "🌙" to "Rahatsız Etme"
        else -> "🔔" to "Normal"
    }
    val quiet = ringer == AudioManager.RINGER_MODE_SILENT || dndOn || vol == 0
    var open by remember { mutableStateOf(false) }

    // Ana ekranda sadece küçük düğme; dokununca alttan küçük panel
    Row(
        Modifier.clip(RoundedCornerShape(999.dp))
            .background(C.surface)
            .border(1.dp, if (quiet) C.warn else C.line, RoundedCornerShape(999.dp))
            .clickable { open = true }
            .padding(horizontal = 12.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SvgIcon(if (quiet) Ico.bellOff else Ico.volume, if (quiet) C.warn else C.text, 16.dp, 2.4f)
        androidx.compose.foundation.layout.Spacer(Modifier.width(6.dp))
        Text("$label${if (dndOn && ringer != AudioManager.RINGER_MODE_NORMAL) " · Rahatsız etme" else ""}", color = if (quiet) C.warn else C.text, fontSize = 13.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
    }

    if (open) SoundSheet(onClose = { open = false }) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SoundButton("🔔", "Normal", ringer == AudioManager.RINGER_MODE_NORMAL, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_NORMAL) }
            SoundButton("📳", "Titreşim", ringer == AudioManager.RINGER_MODE_VIBRATE, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_VIBRATE) }
            SoundButton("🔕", "Sessiz", ringer == AudioManager.RINGER_MODE_SILENT, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_SILENT) }
            SoundButton("🌙", "Rahatsız Etme", dndOn, Modifier.weight(1f), enabled = dndLock != "off") { toggleDnd() }
        }
        if (!volLocked) Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            fun step(d: Int) {
                runCatching { am.setStreamVolume(AudioManager.STREAM_RING, (vol + d).coerceIn(0, max), 0) }
                after()
            }
            SmallSquare("−") { step(-1) }
            Box(Modifier.weight(1f).padding(horizontal = 10.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(C.line)) {
                Box(Modifier.fillMaxWidth(vol.toFloat() / max).height(6.dp).clip(RoundedCornerShape(3.dp)).background(C.accent))
            }
            SmallSquare("+") { step(1) }
            Text("%${vol * 100 / max}", color = C.muted, fontSize = 13.sp, modifier = Modifier.width(44.dp), textAlign = TextAlign.End)
        }
        if (quiet) Text("Sessizdeyken annen/baban arayınca duyulmaz.", color = C.warn, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
        if (dndLock == "off") Muted("Rahatsız etmeyi ebeveynin kapattı.", 12)
        err?.let { Text(it, color = C.bad, fontSize = 12.sp) }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun SoundSheet(onClose: () -> Unit, content: @Composable () -> Unit) {
    androidx.compose.material3.ModalBottomSheet(onDismissRequest = onClose, containerColor = C.surface) {
        Column(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 20.dp)) { content() }
    }
}

@Composable
private fun SmallSquare(t: String, click: () -> Unit) {
    Box(
        Modifier.size(width = 40.dp, height = 34.dp).clip(RoundedCornerShape(14.dp)).background(C.surface2)
            .border(1.dp, C.line, RoundedCornerShape(14.dp)).clickable(onClick = click),
        contentAlignment = Alignment.Center,
    ) { Text(t, color = C.text, fontSize = 20.sp) }
}

@Composable
private fun SoundButton(icon: String, label: String, on: Boolean, modifier: Modifier, enabled: Boolean = true, click: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(20.dp))
            .background(if (on) C.accent.copy(alpha = 0.2f) else C.surface2)
            .border(1.dp, if (on) C.accent else C.line, RoundedCornerShape(20.dp))
            .clickable(enabled = enabled, onClick = click)
            .padding(vertical = 6.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(icon, fontSize = 17.sp, color = if (enabled) C.text else C.muted)
        Text(label, color = if (on) C.text else if (enabled) C.muted else C.line, fontSize = 10.sp,
            fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal, textAlign = TextAlign.Center, lineHeight = 11.sp, maxLines = 1)
    }
}
