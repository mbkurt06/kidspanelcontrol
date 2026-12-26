package app.orbit.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Dersler ekranına dönüş (Home ayarlar) */
object LxNav { var toLessons: () -> Unit = {} }

/** Dersler modülü tasarım sistemi (panel Dersler ekranıyla aynı) */
object Lx {
    fun color(code: String?): Color = when (code) {
        "fr" -> Color(0xFFF2706B); "math" -> Color(0xFF6E9BFF); "bio" -> Color(0xFF5FCB7A); "en" -> Color(0xFF46C2B4)
        "deu" -> Color(0xFFFFC857); "geo" -> Color(0xFF4FB3E8); "phys" -> Color(0xFFA98BFF); "hist" -> Color(0xFFC9935B)
        "eth" -> Color(0xFFFF8FB1); else -> Color(0xFF8C6BFF)
    }
    fun hero(code: String?): List<Color> = when (code) {
        "fr" -> listOf(Color(0xFFC93C36), Color(0xFFA8335A), Color(0xFF6E2A7A))
        "math" -> listOf(Color(0xFF2F5BD3), Color(0xFF3B3FB0), Color(0xFF4A2A8A))
        "bio" -> listOf(Color(0xFF1F8A4C), Color(0xFF17705E), Color(0xFF155866))
        "en" -> listOf(Color(0xFF168F86), Color(0xFF1B6F8C), Color(0xFF26507A))
        "deu" -> listOf(Color(0xFFB9771A), Color(0xFF9A4F1E), Color(0xFF7A2F3A))
        "geo" -> listOf(Color(0xFF1F7FB8), Color(0xFF1D5E9C), Color(0xFF2B3F86))
        "phys" -> listOf(Color(0xFF6A4FD8), Color(0xFF4B3AB0), Color(0xFF33288A))
        "hist" -> listOf(Color(0xFF9A6A3A), Color(0xFF7D4A2E), Color(0xFF5A3030))
        else -> listOf(Color(0xFF7B5CFF), Color(0xFF4F7BFF), Color(0xFF3A3F9A))
    }
    val ink = Color(0xFF10131F)
    val gold = Color(0xFFFFC857)
}

/** Deste adından kitap / ünite ön ekini atar: "Découvertes 1 · Unité 1 · Bonjour" → "Bonjour" */
fun shortDeckName(name: String, book: String?): String {
    var n = name
    if (!book.isNullOrBlank() && n.startsWith(book)) n = n.removePrefix(book).trimStart(' ', '·').trim()
    n = n.replace(Regex("^(Unité|Unit|Kapitel)\\s*\\d+\\s*·\\s*", RegexOption.IGNORE_CASE), "")
    return n.ifBlank { name }
}

/** Ders başlığı: renkli degrade, geri, ad, kitap, sağda rozet */
@Composable
fun LxHero(code: String?, title: String, sub: String?, badge: String?, onBack: (() -> Unit)?) {
    val cols = Lx.hero(code)
    Box(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp))
            .background(Brush.linearGradient(cols))
            .drawBehind {
                drawCircle(Color(0x8CFFC857).copy(alpha = 0.35f), radius = size.height * 0.9f, center = Offset(size.width * 0.95f, 0f))
                drawCircle(Color.White.copy(alpha = 0.16f), radius = 44.dp.toPx(), center = Offset(size.width - 30.dp.toPx(), 20.dp.toPx()), style = Stroke(2.dp.toPx()))
                drawCircle(Color.White.copy(alpha = 0.12f), radius = 68.dp.toPx(), center = Offset(size.width - 30.dp.toPx(), 20.dp.toPx()), style = Stroke(2.dp.toPx()))
            }
            .padding(horizontal = 12.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (onBack != null) Box(
                Modifier.size(40.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.2f)).clickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) { Text("‹", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold) }
            Column(Modifier.weight(1f)) {
                Text(title, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!sub.isNullOrBlank()) Text(sub, color = Color.White.copy(alpha = 0.9f), fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (!badge.isNullOrBlank()) Box(Modifier.clip(RoundedCornerShape(16.dp)).background(Color.Black.copy(alpha = 0.22f)).padding(horizontal = 10.dp, vertical = 6.dp)) {
                Text(badge, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold)
            }
        }
    }
}

/** Sekmeler (Öğrenme yolu / Konular …) */
@Composable
fun LxTabs(tabs: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Color(0xCC10131F)).padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        for ((i, t) in tabs.withIndex()) {
            val on = i == selected
            Box(
                Modifier.weight(1f).height(40.dp).clip(RoundedCornerShape(18.dp)).background(if (on) Color(0xFF2B3566) else Color.Transparent).clickable { onSelect(i) },
                contentAlignment = Alignment.Center,
            ) { Text(t, color = if (on) C.text else C.muted, fontSize = 14.sp, fontWeight = if (on) FontWeight.ExtraBold else FontWeight.Bold, maxLines = 1) }
        }
    }
}

/** Ders kutusu: ikon + ad bir satır, altında ilerleme */
@Composable
fun LxTile(icon: String, name: String, color: Color, progress: Float?, enabled: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(20.dp)).background(C.surface).clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(12.dp)).background(if (enabled) color else color.copy(alpha = 0.45f)), contentAlignment = Alignment.Center) {
                Text(icon, fontSize = 18.sp)
            }
            Text(name, color = if (enabled) C.text else C.muted, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(C.surface2)) {
            if (progress != null && progress > 0f) Box(Modifier.fillMaxWidth(progress.coerceIn(0.03f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(color))
        }
    }
}

/** Kalın, yuvarlak ilerleme çubuğu */
@Composable
fun LxProgress(value: Float, color: Color, modifier: Modifier = Modifier) {
    Box(modifier.height(12.dp).clip(RoundedCornerShape(6.dp)).background(C.surface2)) {
        if (value > 0f) Box(Modifier.fillMaxWidth(value.coerceIn(0.02f, 1f)).height(12.dp).clip(RoundedCornerShape(6.dp)).background(color))
    }
}

@Composable
private fun LxStars(n: Int, size: Int = 12) {
    Row { for (i in 0 until 3) Text("★", color = if (i < n) Lx.gold else Color.White.copy(alpha = 0.25f), fontSize = size.sp) }
}

/** Öğrenme yolundaki bir durak */
sealed class PathStop {
    data class Header(val label: String) : PathStop()
    data class Node(val key: String, val label: String, val stars: Int, val state: Int /* 0 kilitli, 1 açık, 2 sıradaki */, val goal: Boolean = false, val onClick: () -> Unit) : PathStop()
}

/** Duolingo tarzı yol: kıvrımlı noktalı çizgi, parlak duraklar, etiketler */
@Composable
fun LxPathYol(stops: List<PathStop>, color: Color) {
    val nodeH = 140.dp; val unitH = 54.dp
    val zig = listOf(0, 62, 90, 62, 0, -62, -90, -62)
    data class P(val stop: PathStop, val y: Dp, val x: Int)
    val parts = ArrayList<P>(); var y = 4.dp; var k = 0
    for (s in stops) {
        if (s is PathStop.Header) { parts += P(s, y, 0); y += unitH }
        else { parts += P(s, y, zig[k % zig.size]); y += nodeH; k++ }
    }
    val total = y + 8.dp
    BoxWithConstraints(Modifier.fillMaxWidth().height(total)) {
        val cx = maxWidth / 2
        Canvas(Modifier.fillMaxSize()) {
            val pts = parts.filter { it.stop is PathStop.Node }.map { Offset((cx + it.x.dp).toPx(), (it.y + 46.dp).toPx()) }
            if (pts.size > 1) {
                val path = Path().apply {
                    moveTo(pts[0].x, pts[0].y)
                    for (i in 1 until pts.size) { val a = pts[i - 1]; val b = pts[i]; val m = (a.y + b.y) / 2; cubicTo(a.x, m, b.x, m, b.x, b.y) }
                }
                drawPath(path, Color.White.copy(alpha = 0.22f), style = Stroke(6.dp.toPx(), cap = StrokeCap.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(1f, 16.dp.toPx()))))
            }
        }
        for (p in parts) {
            when (val s = p.stop) {
                is PathStop.Header -> Box(Modifier.fillMaxWidth().offset(y = p.y + 10.dp), contentAlignment = Alignment.Center) {
                    Box(Modifier.clip(RoundedCornerShape(17.dp)).background(Color(0xB810131F)).border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(17.dp)).padding(horizontal = 14.dp, vertical = 7.dp)) {
                        Text(s.label.uppercase(), color = Color(0xFFF6B3AE), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)
                    }
                }
                is PathStop.Node -> Column(
                    Modifier.width(170.dp).offset(x = cx - 85.dp + p.x.dp, y = p.y).clickable(onClick = s.onClick),
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    LxNode(s, color)
                    Box(
                        Modifier.widthIn(max = 168.dp).clip(RoundedCornerShape(10.dp)).background(if (s.state == 2) color else Color(0xA810131F)).padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(s.label, color = if (s.state == 2) Lx.ink else Color(0xFFF2F4FA), fontSize = 13.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
                    }
                }
            }
        }
    }
}

@Composable
private fun LxNode(s: PathStop.Node, color: Color) {
    Box(Modifier.size(92.dp), contentAlignment = Alignment.Center) {
        when {
            s.state == 2 -> {
                val frac = (s.stars / 3f).coerceAtLeast(0.08f)
                Canvas(Modifier.size(92.dp)) {
                    val w = 7.dp.toPx(); val r = Size(size.width - w, size.height - w); val o = Offset(w / 2, w / 2)
                    drawArc(Color.White.copy(alpha = 0.16f), 0f, 360f, false, o, r, style = Stroke(w))
                    drawArc(Lx.gold, -90f, 360f * frac, false, o, r, style = Stroke(w, cap = StrokeCap.Round))
                }
                Box(Modifier.size(78.dp).clip(CircleShape).background(Color(0xFF151933)), contentAlignment = Alignment.Center) {
                    Box(
                        Modifier.size(66.dp).clip(CircleShape)
                            .background(Brush.radialGradient(listOf(Color.White.copy(alpha = 0.55f), color), center = Offset(60f, 50f), radius = 120f)),
                        contentAlignment = Alignment.Center,
                    ) { Text("▶", color = Color.White, fontSize = 26.sp) }
                }
            }
            s.stars > 0 -> Box(contentAlignment = Alignment.BottomCenter) {
                Box(Modifier.offset(y = 5.dp).size(70.dp).clip(CircleShape).background(Color(0xFF237A3F)))
                Box(
                    Modifier.size(70.dp).clip(CircleShape)
                        .background(Brush.radialGradient(listOf(Color(0xFFA6F5B8), Color(0xFF4CC46C)), center = Offset(64f, 54f), radius = 130f)),
                    contentAlignment = Alignment.Center,
                ) { Text(if (s.stars >= 3) "👑" else "✓", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.ExtraBold) }
                Box(Modifier.offset(y = 12.dp).clip(RoundedCornerShape(9.dp)).background(Lx.ink).padding(horizontal = 6.dp)) { LxStars(s.stars) }
            }
            s.goal -> Box(
                Modifier.size(62.dp).rotate(45f).clip(RoundedCornerShape(18.dp))
                    .background(Brush.linearGradient(listOf(Lx.gold.copy(alpha = 0.38f), Lx.gold.copy(alpha = 0.1f))))
                    .border(2.dp, Lx.gold.copy(alpha = if (s.state == 0) 0.4f else 0.8f), RoundedCornerShape(18.dp)),
                contentAlignment = Alignment.Center,
            ) { Text("🏆", fontSize = 24.sp, modifier = Modifier.rotate(-45f)) }
            else -> Box(
                Modifier.size(66.dp).clip(CircleShape).background(Color.White.copy(alpha = if (s.state == 1) 0.16f else 0.09f))
                    .border(2.dp, Color.White.copy(alpha = 0.2f), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Text(if (s.state == 1) "▶" else "🔒", color = Color(0xFFC3C9DE), fontSize = 22.sp) }
        }
    }
}

/** Uzay süsü: birkaç yıldız ve gezegen (yol ekranının arkası) */
fun Modifier.lxSky(): Modifier = this.drawBehind {
    var x = 7L
    fun r(): Float { x = (x * 9301 + 49297) % 233280; return x / 233280f }
    val n = (size.height / 60f).toInt().coerceIn(10, 120)
    repeat(n) { drawCircle(Color.White.copy(alpha = 0.2f + r() * 0.55f), radius = (0.8f + r() * 1.8f) * density, center = Offset(r() * size.width, r() * size.height)) }
    val pc = Offset(size.width - 44.dp.toPx(), 90.dp.toPx())
    drawCircle(Color(0x8C8C6BFF), radius = 24.dp.toPx(), center = pc)
}

@Composable
fun LxSpacer(h: Int) = Spacer(Modifier.height(h.dp))
