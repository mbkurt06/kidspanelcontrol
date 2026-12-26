package app.orbit.ui

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.orbit.data.Store
import org.json.JSONObject
import java.io.File

/** Çocuğun seçtiği görünüm: vurgu rengi, arka plan (kendi fotoğrafı dahil), yazı boyutu. Dersler sayfası da aynısını kullanır. */
object Look {
    val accents = listOf(0xFF8C6BFF, 0xFF6E9BFF, 0xFFF2706B, 0xFF5FCB7A, 0xFFFFC857, 0xFFFF8FB1, 0xFF46C2B4)
    val accentNames = listOf("Mor", "Mavi", "Mercan", "Yeşil", "Sarı", "Pembe", "Turkuaz")
    val backgrounds = listOf("space" to "Uzay", "ocean" to "Okyanus", "forest" to "Orman", "sunset" to "Gün batımı", "candy" to "Şeker", "plain" to "Düz")
    val scales = listOf(0.9f, 1f, 1.12f, 1.25f)
    val scaleNames = listOf("Küçük", "Normal", "Büyük", "Çok büyük")

    var accent by mutableIntStateOf(0)
    var bg by mutableStateOf("space")
    var scale by mutableIntStateOf(1)
    var photo by mutableStateOf<ImageBitmap?>(null)
    var font: FontFamily? = null
        private set
    private var inited = false
    private var photoVersion by mutableFloatStateOf(0f)

    val accentColor: Color get() = Color(accents.getOrElse(accent) { accents[0] })
    val textScale: Float get() = scales.getOrElse(scale) { 1f }

    fun init(ctx: Context) {
        if (inited) return
        inited = true
        val p = Store.prefs()
        accent = p.getInt("look_accent", 0)
        bg = p.getString("look_bg", "space") ?: "space"
        scale = p.getInt("look_scale", 1)
        photo = runCatching { File(ctx.filesDir, PHOTO).takeIf { it.exists() }?.let { BitmapFactory.decodeFile(it.path)?.asImageBitmap() } }.getOrNull()
        if (bg == "photo" && photo == null) bg = "space"
        font = runCatching {
            ctx.assets.open("fonts/nunito.ttf").close()
            fun f(w: Int) = Font("fonts/nunito.ttf", ctx.assets, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
            FontFamily(f(400), f(500), f(600), f(700), f(800), f(900))
        }.getOrNull()
    }

    fun save() {
        Store.prefs().edit().putInt("look_accent", accent).putString("look_bg", bg).putInt("look_scale", scale).apply()
    }

    /** Galeriden seçilen resmi küçültüp saklar */
    fun setPhoto(ctx: Context, uri: Uri): Boolean = runCatching {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, o) }
        var s = 1
        while (maxOf(o.outWidth, o.outHeight) / (s * 2) >= 1440) s *= 2
        val bmp = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = s }) } ?: return false
        File(ctx.filesDir, PHOTO).outputStream().use { bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, it) }
        photo = bmp.asImageBitmap(); bg = "photo"; save(); photoVersion += 1f
        true
    }.getOrDefault(false)

    fun clearPhoto(ctx: Context) {
        runCatching { File(ctx.filesDir, PHOTO).delete() }
        photo = null
        if (bg == "photo") bg = "space"
        save()
    }

    /** Dersler sayfasına (WebView) gönderilen ayarlar */
    fun json(ctx: Context): String = JSONObject()
        .put("accent", String.format("#%06X", accents.getOrElse(accent) { accents[0] }.toInt() and 0xFFFFFF))
        .put("bg", bg).put("scale", scale)
        .put("photo", if (bg == "photo") runCatching {
            "data:image/jpeg;base64," + android.util.Base64.encodeToString(File(ctx.filesDir, PHOTO).readBytes(), android.util.Base64.NO_WRAP)
        }.getOrNull() ?: JSONObject.NULL else JSONObject.NULL)
        .toString()

    private const val PHOTO = "look_bg.jpg"

    fun drawBg(scope: DrawScope, key: String = bg) = with(scope) {
        fun radial(c: Color, x: Float, y: Float, r: Float) = drawRect(Brush.radialGradient(listOf(c, c.copy(alpha = 0f)), center = Offset(size.width * x, size.height * y), radius = size.width * r))
        when (key) {
            "photo" -> {
                val img = photo
                if (img == null) drawRect(C.bg) else {
                    val sw = img.width.toFloat(); val sh = img.height.toFloat()
                    val k = maxOf(size.width / sw, size.height / sh)
                    val cw = (size.width / k).toInt(); val ch = (size.height / k).toInt()
                    drawImage(img, IntOffset(((sw - cw) / 2).toInt().coerceAtLeast(0), ((sh - ch) / 2).toInt().coerceAtLeast(0)), IntSize(cw.coerceAtMost(img.width), ch.coerceAtMost(img.height)),
                        dstSize = IntSize(size.width.toInt(), size.height.toInt()))
                    drawRect(Color(0x8C0A0D1A))
                }
            }
            "ocean" -> { drawRect(Brush.verticalGradient(listOf(Color(0xFF145A78), Color(0xFF0F3550), Color(0xFF0B1F33)))); radial(Color(0x8846C2B4), 0.15f, 0.25f, 0.8f); radial(Color(0x664F7BFF), 0.9f, 0.8f, 0.8f) }
            "forest" -> { drawRect(Brush.verticalGradient(listOf(Color(0xFF1F5A3A), Color(0xFF143A2A), Color(0xFF0D2219)))); radial(Color(0x775FCB7A), 0.85f, 0.2f, 0.8f); radial(Color(0x55FFC857), 0.1f, 0.9f, 0.7f) }
            "sunset" -> { drawRect(Brush.verticalGradient(listOf(Color(0xFF6A2A5A), Color(0xFF3A1F55), Color(0xFF1A1438)))); radial(Color(0x99FF9A5A), 0.85f, 0.1f, 0.9f); radial(Color(0x66F2557A), 0.1f, 0.6f, 0.8f) }
            "candy" -> { drawRect(Brush.verticalGradient(listOf(Color(0xFF5A2A7A), Color(0xFF3A2470), Color(0xFF221A4F)))); radial(Color(0x99FF8FB1), 0.9f, 0.25f, 0.8f); radial(Color(0x6646C2B4), 0.1f, 0.85f, 0.8f) }
            "plain" -> drawRect(C.bg)
            else -> {
                drawRect(Brush.verticalGradient(listOf(Color(0xFF1A1640), Color(0xFF121A3A), Color(0xFF0F2233))))
                radial(Color(0xAA3A2D7A), 0.85f, 0.35f, 0.75f)
                radial(Color(0x991E4E6B), 0.1f, 0.85f, 0.8f)
            }
        }
    }
}

/** SVG yol verisiyle çizilen simge (panel Dersler simgeleriyle aynı) */
@Composable
fun SvgIcon(d: String, color: Color, size: Dp = 24.dp, stroke: Float = 2.2f, fill: Boolean = false) {
    val path = androidx.compose.runtime.remember(d) { PathParser().parsePathString(d).toPath() }
    Canvas(Modifier.size(size)) {
        scale(this.size.width / 24f, pivot = Offset.Zero) {
            if (fill) drawPath(path, color, style = Fill)
            else drawPath(path, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

object Ico {
    const val house = "M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10"
    const val play = "M8 5l11 7-11 7z"
    const val tasks = "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"
    const val cog = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
    const val menu = "M4 7h16M4 12h16M4 17h16"
    const val chat = "M4 5h16v11H8l-4 4z"
    const val sun = "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"
    const val moon = "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"
    const val star = "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"
    const val check = "M5 12l5 5 9-10"
    const val clipboard = "M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4"
    const val calendar = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"
    const val award = "M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8.5 13 7 21l5-3 5 3-1.5-8"
    const val book = "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5"
    const val stopwatch = "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M10 2h4M19 6l1.5-1.5"
    const val alarm = "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2 2M5 3 2 6M19 3l3 3"
    const val music = "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"
    const val film = "M3 5h18v14H3zM10 9l5 3-5 3z"
    const val hourglass = "M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"
    const val hand = "M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.5A5.5 5.5 0 0 1 5 15l-1-3a1.5 1.5 0 0 1 2.8-1L8 13"
    const val user = "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"
    const val palette = "M12 3a9 9 0 0 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01M17 11h.01"
    const val key = "M15 7a4 4 0 1 1-3.9 5H4v3h3v3h3v-3h1.1A4 4 0 0 1 15 7z"
    const val wifi = "M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01"
    const val info = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01"
    const val bellOff = "M13.7 21a2 2 0 0 1-3.4 0M18 8a6 6 0 0 0-9.3-5M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14M3 3l18 18"
    const val volume = "M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"
    const val up = "M6 15l6-6 6 6"
    const val down = "M6 9l6 6 6-6"
    const val stack = "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5"
    const val video = "M3 7h12v10H3zM15 10.5l6-3.5v10l-6-3.5"
    const val phone = "M7 2h10v20H7zM11 18h2"
    const val pencil = "M4 20h4L19 9l-4-4L4 16zM14 6l4 4"
    const val lock = "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"
    const val camera = "M4 8h3l2-3h6l2 3h3v11H4zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"
}

/** Renkli kutu içinde çizgi simge */
@Composable
fun SvgBadge(d: String, color: Color, size: Dp = 40.dp, fill: Boolean = false) {
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.32f)).background(color.copy(alpha = 0.2f)), contentAlignment = Alignment.Center) {
        SvgIcon(d, color, size * 0.55f, 2.3f, fill)
    }
}

/** Alt menü düğmesi: renkli, yazısız */
@Composable
fun NavIconButton(d: String, c1: Color, c2: Color, on: Boolean, fill: Boolean = false, big: Boolean = false, badge: Int = 0, onClick: () -> Unit) {
    val w = if (big) 58.dp else 52.dp; val h = if (big) 48.dp else 44.dp
    Box(contentAlignment = Alignment.TopEnd) {
        Box(
            Modifier.padding(top = if (on) 0.dp else 3.dp, bottom = if (on) 3.dp else 0.dp).size(w, h).clip(RoundedCornerShape(if (big) 18.dp else 16.dp))
                .background(if (on) Brush.linearGradient(listOf(c1, c2)) else Brush.linearGradient(listOf(c1.copy(alpha = 0.16f), c1.copy(alpha = 0.16f))))
                .clickable(onClick = onClick),
            contentAlignment = Alignment.Center,
        ) { SvgIcon(d, if (on) Color.White else c1, 26.dp, 2.4f, fill) }
        if (badge > 0) Box(Modifier.size(20.dp).clip(CircleShape).background(C.bad), contentAlignment = Alignment.Center) {
            Text("$badge", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
        }
    }
}

/** Görünüm ayarları */
@Composable
fun LookScreen() {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val pick = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri ->
        if (uri != null && !Look.setPhoto(ctx, uri)) android.widget.Toast.makeText(ctx, "Resim açılamadı", android.widget.Toast.LENGTH_SHORT).show()
    }
    Card {
        Text("Renk", color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            for ((i, a) in Look.accents.withIndex()) {
                val on = Look.accent == i
                Box(
                    Modifier.size(38.dp).clip(CircleShape).background(Color(a))
                        .border(if (on) 3.dp else 0.dp, Color.White, CircleShape)
                        .clickable { Look.accent = i; Look.save() },
                    contentAlignment = Alignment.Center,
                ) { if (on) Text("✓", color = Color.White, fontWeight = FontWeight.Black) }
            }
        }
    }
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Arka plan", color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            if (Look.photo != null) Text("Fotoğrafı kaldır", color = C.muted, fontSize = 13.sp, modifier = Modifier.clickable { Look.clearPhoto(ctx) }.padding(6.dp))
        }
        val opts = Look.backgrounds + ("photo" to "Kendi fotoğrafın")
        for (row in opts.chunked(4)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for ((k, name) in row) {
                    val on = Look.bg == k
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Box(
                            Modifier.fillMaxWidth().aspectRatio(0.75f).clip(RoundedCornerShape(16.dp))
                                .drawBehind { if (k == "photo" && Look.photo == null) drawRect(C.surface2) else Look.drawBg(this, k) }
                                .border(if (on) 3.dp else 1.dp, if (on) Color.White else C.line, RoundedCornerShape(16.dp))
                                .clickable { if (k == "photo") pick.launch("image/*") else { Look.bg = k; Look.save() } },
                            contentAlignment = Alignment.Center,
                        ) { if (k == "photo" && Look.photo == null) SvgIcon(Ico.camera, C.muted, 26.dp) }
                        Text(name, color = if (on) C.text else C.muted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    }
                }
                repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
    Card {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Yazı boyutu", color = C.text, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            Text(Look.scaleNames.getOrElse(Look.scale) { "" }, color = C.muted, fontSize = 13.sp)
        }
        Slider(
            value = Look.scale.toFloat(), onValueChange = { Look.scale = it.toInt() }, onValueChangeFinished = { Look.save() },
            valueRange = 0f..3f, steps = 2,
            colors = SliderDefaults.colors(thumbColor = Look.accentColor, activeTrackColor = Look.accentColor),
        )
        Text("Örnek: Bugün 3 görevin var.", color = C.text, fontSize = 16.sp)
    }
    Spacer(Modifier.height(4.dp))
}
