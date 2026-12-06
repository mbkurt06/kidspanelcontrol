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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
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
 * Ana ekranda "Ses" kartı: çocuk telefonu normal bir telefondaki gibi sessize, titreşime, rahatsız etmeye alır,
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

    val nowText = buildList {
        add(when (ringer) { AudioManager.RINGER_MODE_SILENT -> "Sessiz"; AudioManager.RINGER_MODE_VIBRATE -> "Titreşim"; else -> "Normal" })
        if (dndOn) add("Rahatsız Etme")
    }.joinToString(" · ")

    Card {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("SES", color = C.muted, fontSize = 13.sp, letterSpacing = 0.5.sp, modifier = Modifier.weight(1f))
            Text("şu an: $nowText", color = C.muted, fontSize = 13.sp)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SoundButton("🔔", "Normal", ringer == AudioManager.RINGER_MODE_NORMAL, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_NORMAL) }
            SoundButton("📳", "Titreşim", ringer == AudioManager.RINGER_MODE_VIBRATE, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_VIBRATE) }
            SoundButton("🔕", "Sessiz", ringer == AudioManager.RINGER_MODE_SILENT, Modifier.weight(1f)) { setRinger(AudioManager.RINGER_MODE_SILENT) }
            SoundButton("🌙", "Rahatsız Etme", dndOn, Modifier.weight(1f), enabled = dndLock != "off") { toggleDnd() }
        }
        if (!volLocked) Row(verticalAlignment = Alignment.CenterVertically) {
            Text("🔈 Zil", color = C.muted, fontSize = 13.sp)
            Spacer(Modifier.width(8.dp))
            Slider(
                value = vol.toFloat(), valueRange = 0f..max.toFloat(), steps = (max - 1).coerceAtLeast(0),
                onValueChange = { v ->
                    runCatching { am.setStreamVolume(AudioManager.STREAM_RING, v.toInt(), 0) }
                    after()
                },
                colors = SliderDefaults.colors(thumbColor = C.text, activeTrackColor = C.accent, inactiveTrackColor = C.line),
                modifier = Modifier.weight(1f),
            )
            Text("%${vol * 100 / max}", color = C.muted, fontSize = 13.sp, modifier = Modifier.width(44.dp), textAlign = TextAlign.End)
        }
        if (ringer == AudioManager.RINGER_MODE_SILENT || dndOn || vol == 0)
            Text("Sessizdeyken annen/baban arayınca telefon duyulmaz.", color = C.warn, fontSize = 13.sp)
        if (dndLock == "off") Muted("Rahatsız etmeyi ebeveynin kapattı.", 12)
        err?.let { Text(it, color = C.bad, fontSize = 13.sp) }
    }
}

@Composable
private fun SoundButton(icon: String, label: String, on: Boolean, modifier: Modifier, enabled: Boolean = true, click: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(14.dp))
            .background(if (on) C.accent.copy(alpha = 0.2f) else C.surface2)
            .border(1.dp, if (on) C.accent else C.line, RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = click)
            .padding(vertical = 10.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(icon, fontSize = 24.sp, color = if (enabled) C.text else C.muted)
        Text(label, color = if (on) C.text else if (enabled) C.muted else C.line, fontSize = 12.sp,
            fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal, textAlign = TextAlign.Center, lineHeight = 14.sp)
    }
}
