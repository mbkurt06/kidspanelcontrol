package app.orbit.data

import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONArray
import org.json.JSONObject

/**
 * Diğer dersler (Deutsch, Biologie, Erdkunde, Physik, Geschichte, Ethik): konu (deste) ve soruları.
 * Soru türleri (study_items.type):
 *  begriff   {term, def, ex?, alt?[], info?{ad:değer}, img?, ref?, tag?}  → kart, yazma, seçmeli, eşleştirme, boşluk, doğru/yanlış üretilir
 *  wahl      {q, options[], answer:int, img?, sol?}
 *  luecke    {text:"… [[Wort|Alternatif]] …", bank?[], sol?}
 *  rf        {s, answer:bool, sol?}
 *  reihe     {q, items[] (doğru sırada), years?[]}
 *  gruppe    {q, groups[], items:[{t, g:int}]}
 *  beschrift {q, img, marks:[{x,y,a}] (0–1 arası konum), extra?[]}
 *  rechnen   {q, given?, sought?, formula?, answer, unit?, tol?, sol?, img?}
 *  frei      {q, model, check?[]}  (testte ebeveyn puanlar)
 */
object SubjectItems {
    val state = MutableStateFlow<Map<String, List<MDeck>>>(emptyMap())

    fun cached(code: String): List<MDeck>? {
        state.value[code]?.let { return it }
        val s = Store.prefs().getString("subj_$code", null)?.let { runCatching { MathItems.parse(it) }.getOrNull() } ?: return null
        state.value = state.value + (code to s)
        return s
    }

    fun load(code: String): String? = runCatching {
        val raw = Api.rpc("device_study_items", JSONObject().put("p_subject", code))
        state.value = state.value + (code to MathItems.parse(raw))
        Store.prefs().edit().putString("subj_$code", raw).apply()
        null
    }.getOrElse { if (cached(code) == null) (it.message ?: "hata") else "İnternet yok, son kaydedilen liste gösteriliyor" }

    /** Görev testindeki "begriff" soruları: cevap şekline göre seçmeli (b_wahl) ya da yazma (b_write) olur */
    fun prepareTest(qs: List<VQ>, answerMode: String): List<VQ> {
        val pool = qs.filter { it.method == "begriff" }.mapNotNull { it.data }
        return qs.map { q ->
            if (q.method != "begriff" || q.data == null) q
            else {
                val mc = answerMode != "write" && pool.size >= 4
                if (mc) q.copy(method = "b_wahl", data = withOptions(q.data, pool, "d2t"), dir = "d2t") else q.copy(method = "b_write", dir = "d2t")
            }
        }
    }

    /** Seçmeli için 3 yanlış şık ekler (_opts) */
    fun withOptions(d: JSONObject, pool: List<JSONObject>, dir: String): JSONObject {
        val key = if (dir == "t2d") "def" else "term"
        val right = d.optString(key)
        val other = if (dir == "t2d") "term" else "def"
        val picks = pool.filter { it.optString(key).isNotBlank() && !it.optString(key).equals(right, true) }.distinctBy { it.optString(key) }.shuffled().take(3)
        // yanlış şıkların açıklaması: her seçeneğin aslında neyin tanımı / ne demek olduğu
        val why = JSONObject().apply { for (p in picks) put(p.optString(key), p.optString(other)) }
        return JSONObject(d.toString()).put("_opts", JSONArray(picks.map { it.optString(key) })).put("_why", why)
    }
}
