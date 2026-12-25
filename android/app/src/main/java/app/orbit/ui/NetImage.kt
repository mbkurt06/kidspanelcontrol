package app.orbit.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Soru / bilgi kartı resmi: data URI ya da https adresi (telefonda önbelleğe alınır) */
object NetImage {
    private val mem = HashMap<String, ImageBitmap>()

    fun decodeData(src: String): ImageBitmap? = runCatching {
        val b = Base64.decode(src.substringAfter(","), Base64.DEFAULT); BitmapFactory.decodeByteArray(b, 0, b.size)?.asImageBitmap()
    }.getOrNull()

    fun isImage(src: String?) = src != null && (src.startsWith("data:image") || src.startsWith("https://"))

    suspend fun load(url: String): ImageBitmap? = mem[url] ?: withContext(Dispatchers.IO) {
        runCatching {
            val dir = File(app.orbit.data.Store.appCtx.cacheDir, "img").apply { mkdirs() }
            val f = File(dir, url.hashCode().toUInt().toString(16) + ".img")
            if (!f.exists() || f.length() == 0L) {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 10000; c.readTimeout = 20000
                c.inputStream.use { inp -> f.outputStream().use { inp.copyTo(it) } }
            }
            BitmapFactory.decodeFile(f.absolutePath)?.asImageBitmap()
        }.getOrNull()
    }?.also { mem[url] = it }
}

@Composable
fun rememberImage(src: String?): ImageBitmap? {
    if (src == null) return null
    if (src.startsWith("data:image")) return remember(src) { NetImage.decodeData(src) }
    if (!src.startsWith("https://")) return null
    var bmp by remember(src) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(src) { bmp = NetImage.load(src) }
    return bmp
}
