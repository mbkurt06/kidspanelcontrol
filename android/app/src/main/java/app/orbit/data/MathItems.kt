package app.orbit.data

import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.pow

/** Matematik: konu (deste) ve soruları */
data class MItem(val id: String, val type: String, val data: JSONObject, val last: Boolean?)
data class MDeck(val id: String, val name: String, val book: String?, val unit: Int, val section: Int, val items: List<MItem>,
                 /** öğrenme yolu: kazanılan yıldız (0–3) ve yapılan ders sayısı */ val stars: Int = 0, val lessons: Int = 0) {
    val done get() = items.count { it.last != null }
    val right get() = items.count { it.last == true }
}

object MathItems {
    val state = MutableStateFlow<List<MDeck>?>(null)

    internal fun parse(raw: String): List<MDeck> {
        val a = JSONObject(raw).optJSONArray("decks") ?: JSONArray()
        return (0 until a.length()).map { k ->
            val d = a.getJSONObject(k)
            val its = d.optJSONArray("items") ?: JSONArray()
            MDeck(d.getString("id"), d.optString("name"), d.optString("book").takeIf { it.isNotBlank() && !d.isNull("book") },
                d.optInt("unit"), d.optInt("section"),
                (0 until its.length()).map { j ->
                    val x = its.getJSONObject(j)
                    MItem(x.getString("id"), x.optString("type"), x.optJSONObject("data") ?: JSONObject(), if (x.isNull("last")) null else x.optBoolean("last"))
                }, d.optInt("stars"), d.optInt("lessons"))
        }
    }

    fun cached(): List<MDeck>? {
        state.value?.let { return it }
        val s = Store.prefs().getString("mathItems", null)?.let { runCatching { parse(it) }.getOrNull() }
        if (s != null) state.value = s
        return s
    }

    fun load(): String? = runCatching {
        val raw = Api.rpc("device_study_items", JSONObject().put("p_subject", "math"))
        state.value = parse(raw)
        Store.prefs().edit().putString("mathItems", raw).apply()
        null
    }.getOrElse { it.message ?: "hata" }

    fun q(it: MItem, i: Int, sec: Int = -1) = VQ(it.type, dir = "math", i = i, item = it.id, data = it.data, sec = sec)
}

/** Basit ifade çözümleyici: sayı (virgüllü), kesir a/b, · * : / + −, ^, parantez, gizli çarpma (2x, 3(x+1)) */
object MathEval {
    private class P(s: String, val env: Map<Char, Double>) {
        val t: List<String> = tokenize(s)
        var i = 0
        fun peek() = t.getOrNull(i)
        fun eat() = t[i++]
        fun parse(): Double { val v = expr(0); if (peek() != null) error("trail"); return v }
        fun bp(op: String) = when (op) { "+", "-" -> 10; "·", ":" -> 20; else -> -1 }
        fun expr(min: Int): Double {
            var l = unary()
            while (true) {
                val op = peek() ?: break
                if (op in listOf("+", "-", "·", ":")) {
                    val b = bp(op); if (b < min) break
                    eat(); val r = expr(b + 1)
                    l = when (op) { "+" -> l + r; "-" -> l - r; "·" -> l * r; else -> l / r }
                } else if (op[0].isDigit() || op[0].isLetter() || op == "(" || op == "{") {
                    if (20 < min) break
                    l *= expr(21)
                } else break
            }
            return l
        }
        fun unary(): Double = when (peek()) { "-" -> { eat(); -power() }; "+" -> { eat(); power() }; else -> power() }
        fun power(): Double {
            val b = frac()
            if (peek() == "^") { eat(); val e = if (peek() == "-") { eat(); -atom() } else atom(); return b.pow(e) }
            return b
        }
        fun frac(): Double { var a = atom(); while (peek() == "/") { eat(); a /= atom() }; return a }
        fun atom(): Double {
            val x = peek() ?: error("eof"); eat()
            if (x == "(" || x == "{") { val v = expr(0); val c = peek(); if (c == ")" || c == "}") eat(); return v }
            if (x[0].isDigit()) return x.replace(',', '.').toDouble()
            if (x[0].isLetter()) return env[x[0]] ?: error("var")
            error("tok $x")
        }
    }

    fun tokenize(src: String): List<String> {
        val s = src.replace('−', '-').replace('–', '-').replace('*', '·').replace('×', '·').replace('[', '(').replace(']', ')')
            .replace("²", "^2").replace("³", "^3").replace('÷', ':').replace('.', ',')
        val out = ArrayList<String>(); var k = 0
        while (k < s.length) {
            val c = s[k]
            when {
                c.isWhitespace() -> k++
                c.isDigit() || (c == ',' && k + 1 < s.length && s[k + 1].isDigit()) -> {
                    val st = k; k++
                    while (k < s.length && (s[k].isDigit() || (s[k] == ',' && k + 1 < s.length && s[k + 1].isDigit()))) k++
                    out.add(s.substring(st, k).let { if (it.startsWith(",")) "0$it" else it })
                }
                c.isLetter() -> { out.add(c.lowercaseChar().toString()); k++ }
                c in "+-·:/^(){}" -> { out.add(c.toString()); k++ }
                else -> error("char $c")
            }
        }
        return out
    }

    fun eval(s: String, env: Map<Char, Double> = emptyMap()): Double? = runCatching { P(s, env).parse() }.getOrNull()?.takeIf { it.isFinite() }

    private fun close(a: Double, b: Double) = abs(a - b) <= 1e-7 * max(1.0, max(abs(a), abs(b)))

    /** Sayı cevabı: 3/2 = 1,5; ifade de yazılabilir */
    fun sameNumber(given: String, expected: String): Boolean {
        val g = eval(given) ?: return false
        val e = eval(expected) ?: return false
        return close(g, e)
    }

    private fun vars(s: String) = s.filter { it.isLetter() }.lowercase().toSet()

    /** Terim cevabı: rastgele değerlerle aynı sonucu veriyorsa eşdeğer */
    fun sameTerm(given: String, expected: String): Boolean {
        if (given.isBlank()) return false
        val vs = vars(given) + vars(expected)
        if (!vars(given).all { it in vars(expected) } && vars(expected).isNotEmpty()) return false
        val rnd = java.util.Random(7)
        repeat(6) { k ->
            val env = vs.associateWith { (rnd.nextInt(17) - 8) + (k + 1) / 7.0 }
            val g = eval(given, env) ?: return false
            val e = eval(expected, env) ?: return false
            if (!close(g, e)) return false
        }
        return true
    }

    /** Ausklammern: "5 · (2x + 3)" biçimi beklenir */
    fun factored(given: String, k: String): Boolean {
        val g = given.replace(" ", "").replace("·", "").replace("*", "").replace('−', '-')
        return g.startsWith("$k(") || g.startsWith("${k.replace(".", ",")}(")
    }
}
