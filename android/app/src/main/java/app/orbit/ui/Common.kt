package app.orbit.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.window.DialogProperties
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.unit.sp
import androidx.core.graphics.drawable.toBitmap

object C {
    val bg = Color(0xFF10131F)
    val surface = Color(0xEB1A1F33)
    val surface2 = Color(0xFF242A42)
    val line = Color(0xFF2E3552)
    val text = Color(0xFFF2F4FA)
    val muted = Color(0xFFA3AAC2)
    val accent: Color get() = Look.accentColor
    val blue = Color(0xFF6E9BFF)
    val good = Color(0xFF5FCB7A)
    val warn = Color(0xFFFFC857)
    val bad = Color(0xFFF2706B)
    val coral = Color(0xFFF2706B)
    val teal = Color(0xFF46C2B4)
}

/** Çocuğun seçtiği arka plan (Görünüm ayarı) */
fun Modifier.orbitBg(): Modifier = this.drawBehind { Look.drawBg(this) }

@Composable
fun OrbitTheme(content: @Composable () -> Unit) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    Look.init(ctx.applicationContext)
    val base = androidx.compose.material3.Typography()
    val f = Look.font
    val typo = if (f == null) base else androidx.compose.material3.Typography(
        displayLarge = base.displayLarge.copy(fontFamily = f), displayMedium = base.displayMedium.copy(fontFamily = f), displaySmall = base.displaySmall.copy(fontFamily = f),
        headlineLarge = base.headlineLarge.copy(fontFamily = f), headlineMedium = base.headlineMedium.copy(fontFamily = f), headlineSmall = base.headlineSmall.copy(fontFamily = f),
        titleLarge = base.titleLarge.copy(fontFamily = f), titleMedium = base.titleMedium.copy(fontFamily = f), titleSmall = base.titleSmall.copy(fontFamily = f),
        bodyLarge = base.bodyLarge.copy(fontFamily = f), bodyMedium = base.bodyMedium.copy(fontFamily = f), bodySmall = base.bodySmall.copy(fontFamily = f),
        labelLarge = base.labelLarge.copy(fontFamily = f, fontWeight = FontWeight.ExtraBold), labelMedium = base.labelMedium.copy(fontFamily = f), labelSmall = base.labelSmall.copy(fontFamily = f),
    )
    val d = androidx.compose.ui.platform.LocalDensity.current
    androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalDensity provides androidx.compose.ui.unit.Density(d.density, d.fontScale * Look.textScale)) {
        MaterialTheme(
            colorScheme = darkColorScheme(
                primary = C.accent, onPrimary = Color.White, background = C.bg, surface = C.surface, onSurface = C.text, onBackground = C.text,
                surfaceVariant = C.surface2, onSurfaceVariant = C.muted, outline = C.line,
                secondary = C.accent, tertiary = C.teal, secondaryContainer = C.accent.copy(alpha = 0.25f), onSecondaryContainer = C.text,
                surfaceContainer = Color(0xFF1E2338), surfaceContainerHigh = Color(0xFF242A42), surfaceContainerHighest = Color(0xFF2B3150), surfaceContainerLow = Color(0xFF1A1F33),
            ),
            typography = typo,
            shapes = androidx.compose.material3.Shapes(
                extraSmall = RoundedCornerShape(12.dp), small = RoundedCornerShape(16.dp), medium = RoundedCornerShape(20.dp),
                large = RoundedCornerShape(26.dp), extraLarge = RoundedCornerShape(30.dp),
            ),
            content = content,
        )
    }
}

fun minutesText(min: Long): String = when {
    min < 60 -> "$min dk"
    min % 60 == 0L -> "${min / 60} sa"
    else -> "${min / 60} sa ${min % 60} dk"
}

@Composable
fun Card(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(C.surface)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) { content() }
}

@Composable
fun Ring(remaining: Float, color: Color, size: Dp, content: @Composable () -> Unit) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(size)) {
            val w = 10.dp.toPx()
            val inset = w / 2
            val arcSize = Size(this.size.width - w, this.size.height - w)
            drawArc(Color.White.copy(alpha = 0.1f), 0f, 360f, false, Offset(inset, inset), arcSize, style = Stroke(w))
            drawArc(color, -90f, 360f * remaining.coerceIn(0f, 1f), false, Offset(inset, inset), arcSize, style = Stroke(w, cap = StrokeCap.Round))
        }
        content()
    }
}

@Composable
fun AppIcon(pkg: String, size: Dp) {
    val ctx = LocalContext.current
    if (pkg.startsWith(app.orbit.data.WebApps.PREFIX) || pkg.startsWith(app.orbit.data.Videos.PREFIX)) {
        val video = pkg.startsWith(app.orbit.data.Videos.PREFIX) || app.orbit.data.WebApps.byPkg(pkg)?.isVideos == true
        Box(Modifier.size(size).clip(RoundedCornerShape(16.dp)).background(if (video) Color(0xFFE53935) else C.blue), contentAlignment = Alignment.Center) {
            Text(if (video) "▶" else "🌐", color = Color.White, fontSize = (size.value * 0.45f).sp)
        }
        return
    }
    val bmp = remember(pkg) {
        runCatching { ctx.packageManager.getApplicationIcon(pkg).toBitmap(128, 128).asImageBitmap() }.getOrNull()
    }
    if (bmp != null) Image(bmp, null, Modifier.size(size).clip(RoundedCornerShape(16.dp)))
    else Box(Modifier.size(size).clip(RoundedCornerShape(16.dp)).background(C.surface2))
}

@Composable
fun AppTile(pkg: String, label: String, onClick: () -> Unit) {
    Column(
        Modifier.width(76.dp).clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick).padding(6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        AppIcon(pkg, 48.dp)
        Spacer(Modifier.height(6.dp))
        Text(label, color = C.text, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
    }
}

@Composable
fun Title(text: String) = Text(text, color = C.text, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold)

/** Halka içi süre: büyük saat, altında dakika (taşmaz) */
@Composable
fun RingTime(min: Long, color: Color = C.text) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        if (min >= 60) {
            Text("${min / 60} sa", color = color, fontSize = 24.sp, fontWeight = FontWeight.Black, lineHeight = 26.sp)
            Text("${min % 60} dk", color = C.muted, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        } else {
            Text("$min", color = color, fontSize = 26.sp, fontWeight = FontWeight.Black, lineHeight = 28.sp)
            Text("dk", color = C.muted, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/** Küçük bilgi kutusu: başlık + değer */
@Composable
fun StatPill(label: String, value: String, color: Color = C.text, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.06f)).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Text(label, color = C.muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
        Text(value, color = color, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
    }
}

/** Renkli yuvarlak kare içinde simge (emoji) */
@Composable
fun IconBadge(icon: String, color: Color, size: Dp = 40.dp) {
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.32f)).background(color.copy(alpha = 0.22f)), contentAlignment = Alignment.Center) {
        Text(icon, fontSize = (size.value * 0.5f).sp)
    }
}

@Composable
fun Muted(text: String, size: Int = 14) = Text(text, color = C.muted, fontSize = size.sp)

@Composable
fun Info(text: String) {
    var open by remember { mutableStateOf(false) }
    Text("ⓘ", color = C.muted, fontSize = 16.sp, modifier = Modifier.clickable { open = true })
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        properties = DialogProperties(dismissOnBackPress = true, dismissOnClickOutside = true),
        text = { Text(text, color = C.text, modifier = Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) },
        confirmButton = { TextButton(onClick = { open = false }) { Text("Tamam") } },
    )
}

fun launch(ctx: Context, pkg: String): Boolean {
    if (pkg.startsWith(app.orbit.data.WebApps.PREFIX)) return openWebApp(ctx, pkg)
    if (pkg.startsWith(app.orbit.data.Videos.PREFIX)) return openVideoList(ctx, pkg.removePrefix(app.orbit.data.Videos.PREFIX), null)
    val i = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return false
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return runCatching { ctx.startActivity(i); true }.getOrDefault(false)
}

/** Web uygulamasını aç (Orbit içi tarayıcı) */
fun openWebApp(ctx: Context, pkg: String): Boolean = runCatching {
    ctx.startActivity(Intent(ctx, WebActivity::class.java).putExtra("id", pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
}.getOrDefault(false)

/** Video listesini oynatıcıda aç (videoId verilmezse ilk izlenmemiş) */
fun openVideoList(ctx: Context, listId: String, videoId: String?): Boolean = runCatching {
    ctx.startActivity(Intent(ctx, VideoPlayerActivity::class.java).putExtra("list", listId).putExtra("video", videoId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
}.getOrDefault(false)

fun goHome(ctx: Context) {
    runCatching {
        ctx.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
