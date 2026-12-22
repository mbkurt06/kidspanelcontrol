package app.orbit

import app.orbit.engine.AppRule
import app.orbit.engine.DayUsage
import app.orbit.engine.Group
import app.orbit.engine.Mode
import app.orbit.engine.ModeAppRule
import app.orbit.engine.Profile
import app.orbit.engine.RuleEngine
import app.orbit.engine.Rules
import app.orbit.engine.SecRule
import app.orbit.engine.Section
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Kullanım profilinin grup / uygulama kuralları ve Orbit profilleri (çocuğa göre farklı). */
class ModeAppRulesTest {
    private val zone = ZoneId.of("Europe/Berlin")
    private val day = LocalDate.of(2026, 12, 2)
    private fun at(h: Int, m: Int = 0) = ZonedDateTime.of(day, LocalTime.of(h, m), zone)
    private fun t(s: String) = LocalTime.parse(s)

    private val apps = listOf(
        AppRule("com.game", "Oyun", Group.TIMED, true, null),
        AppRule("com.yt", "YouTube", Group.TIMED, true, null),
        AppRule("com.edu", "Duolingo", Group.TIMED, true, null),
        AppRule("com.insta", "Insta", Group.TIMED, true, null),
        AppRule("com.phone", "Telefon", Group.ALWAYS_OPEN, true, null),
    ).associateBy { it.pkg }

    private fun mode(budget: Int? = null, counts: Boolean = true) = Mode(
        "m1", "Akşam", "#000", emptySet(), emptySet(), budget, counts, false, false, emptyList(), 50,
        appRules = mapOf(
            "*" to ModeAppRule(SecRule.TIMED),
            "grp:g-game" to ModeAppRule(SecRule.TIMED, 20),
            "grp:g-social" to ModeAppRule(SecRule.BLOCKED),
            "com.edu" to ModeAppRule(SecRule.OPEN),
        ),
    )

    private fun rules(m: Mode) = Rules(
        apps = apps,
        profiles = mapOf("p1" to Profile("p1", "Her gün", 90, null, emptyList(), emptyList(), emptyList())),
        assignments = (1..7).associateWith { "p1" },
        modes = mapOf(m.id to m),
        sections = listOf(Section("aksam", "p1", "Akşam", t("16:00"), t("21:00"), 60, false, SecRule.TIMED, 0, modeId = m.id)),
        groupOf = mapOf("com.game" to "g-game", "com.insta" to "g-social"),
    )

    private fun use(e: RuleEngine, u: DayUsage, pkg: String, z: ZonedDateTime, min: Int): DayUsage {
        val v = e.verdict(pkg, e.snapshot(z, u), u)
        assertTrue("$pkg kullanılabilmeli: ${v.reason}", v.allowed)
        return e.account(u, pkg, v, min * 60L)
    }

    @Test
    fun groupAndAppRulesOfUsageProfile() {
        val e = RuleEngine(rules(mode()))
        var u = DayUsage(day)
        val s = e.snapshot(at(17), u)
        assertEquals("m1", s.activeMode?.id)
        // Serbest: açık, süreden düşmez
        u = use(e, u, "com.edu", at(17), 30)
        assertEquals(60 * 60L, e.snapshot(at(17, 30), u).remainingSeconds)
        // Kilitli grup
        assertFalse(e.verdict("com.insta", e.snapshot(at(17, 30), u), u).allowed)
        // Oyunlar en fazla 20 dk, bölüm süresinden düşer
        u = use(e, u, "com.game", at(17, 30), 20)
        assertEquals(40 * 60L, e.snapshot(at(17, 50), u).remainingSeconds)
        assertFalse(e.verdict("com.game", e.snapshot(at(17, 50), u), u).allowed)
        // Diğer uygulamalar süreli: kalan süreyle devam
        u = use(e, u, "com.yt", at(17, 50), 40)
        assertFalse(e.verdict("com.yt", e.snapshot(at(18, 30), u), u).allowed)
        // Her zaman açık uygulama etkilenmez
        assertTrue(e.verdict("com.phone", e.snapshot(at(18, 30), u), u).allowed)
    }

    @Test
    fun profileOwnTimeFirstThenNormal() {
        // Var · 10 dk: önce profilin süresi düşer, sonra bölümün süresi
        val e = RuleEngine(rules(mode(budget = 10, counts = false)))
        var u = use(e, DayUsage(day), "com.yt", at(17), 10)
        assertEquals(60 * 60L, e.snapshot(at(17, 10), u).remainingSeconds)
        u = use(e, u, "com.yt", at(17, 10), 5)
        assertEquals(55 * 60L, e.snapshot(at(17, 15), u).remainingSeconds)
    }

    @Test
    fun unlimitedProfileDoesNotCount() {
        val e = RuleEngine(rules(mode(budget = null, counts = false)))
        val u = use(e, DayUsage(day), "com.yt", at(17), 90)
        assertEquals(60 * 60L, e.snapshot(at(18, 30), u).remainingSeconds)
    }

    @Test
    fun parentGivenTimeRaisesProfileCap() {
        // Diğer uygulamalar: süreli, en fazla 10 dk; ebeveyn 20 dk verdi → 30 dk'ya kadar
        val m = Mode("m1", "Sabah", "#000", emptySet(), emptySet(), null, true, false, false, emptyList(), 50,
            appRules = mapOf("*" to ModeAppRule(SecRule.TIMED, 10)))
        val gift = app.orbit.engine.Grant("g1", 20, day, null, null, null, source = "manual")
        val e = RuleEngine(rules(m).copy(grants = listOf(gift)))
        var u = use(e, DayUsage(day), "com.yt", at(17), 25)
        val s25 = e.snapshot(at(17, 25), u)
        val v25 = e.verdict("com.yt", s25, u)
        assertTrue("25 dk sonra açık olmalı: ${v25.reason} · hediye=${e.parentGiftMinutes(s25)} · kalan=${s25.remainingSeconds} · mod=${s25.activeMode?.id} · mc=${u.buckets}", v25.allowed)
        u = use(e, u, "com.yt", at(17, 25), 5)
        assertFalse(e.verdict("com.yt", e.snapshot(at(17, 30), u), u).allowed)
        assertEquals(0L, e.modeCapLeftSeconds(e.snapshot(at(17, 30), u), u))
    }

    @Test
    fun parsesOrbitProfilesAndPerChildChoices() {
        val b = JSONObject()
            .put("child_id", "c1")
            .put("orbit_profiles", JSONArray()
                .put(JSONObject().put("id", "op-night").put("screens", JSONArray(listOf("alarms", "timer"))))
                .put(JSONObject().put("id", "op-book").put("screens", JSONArray(listOf("alarms", "music")))))
            .put("modes", JSONArray()
                .put(JSONObject().put("id", "m-open").put("name", "Serbest").put("builtin", "open").put("others_blocked", false))
                .put(JSONObject().put("id", "m-kiosk").put("name", "Tam kilit").put("kiosk_enabled", true).put("orbit_profile_id", "op-night")))
            .put("sections", JSONArray()
                .put(JSONObject().put("id", "s1").put("profile_id", "p1").put("name", "Gece").put("start_time", "21:00:00").put("end_time", "06:40:00")
                    .put("default_rule", "open").put("kiosk", false).put("mode_id", "m-open")
                    .put("mode_by_child", JSONObject().put("c1", "m-kiosk"))
                    .put("orbit_profile_id", "op-night").put("orbit_by_child", JSONObject().put("c1", "op-book")))
                .put(JSONObject().put("id", "s2").put("profile_id", "p1").put("name", "Gündüz").put("start_time", "10:00:00").put("end_time", "21:00:00")
                    .put("default_rule", "timed").put("mode_id", "m-open")))
            .put("child", JSONObject().put("kiosk_settings", JSONObject().put("orbit_profile_id", "op-night")))
        val r = app.orbit.data.Parse.rulesFromBundle(b)
        val night = r.sections.first { it.id == "s1" }
        assertEquals("m-kiosk", night.modeId)
        assertTrue(night.kiosk)
        assertEquals(SecRule.BLOCKED, night.defaultRule)
        assertEquals(setOf("alarms", "music"), night.orbitScreens)
        assertNull(r.sections.first { it.id == "s2" }.orbitScreens)
        assertEquals(setOf("alarms", "timer"), r.modes.getValue("m-kiosk").screenLimit)
        assertEquals(setOf("alarms", "timer"), r.kiosk.screens)
        // Başka çocuk: genel seçim
        val r2 = app.orbit.data.Parse.rulesFromBundle(JSONObject(b.toString()).put("child_id", "c2"))
        assertEquals("m-open", r2.sections.first { it.id == "s1" }.modeId)
        assertEquals(setOf("alarms", "timer"), r2.sections.first { it.id == "s1" }.orbitScreens)
    }

    @Test
    fun tempOpenAfterMorningDoesNotBecomeUnlimited() {
        // Sabah (günlük süreden düşmez) bitti, Tam kilit sürüyor; ebeveyn 15 dk verip 21:00'e kadar kilidi açtı
        val sabah = Mode("ms", "Sabah", "#000", emptySet(), emptySet(), 10, false, false, false, emptyList(), 50,
            appRules = mapOf("*" to ModeAppRule(SecRule.TIMED, 10)))
        val sureli = Mode("mt", "Süreli", "#000", emptySet(), emptySet(), null, true, false, false, emptyList(), 50)
        val gift = app.orbit.engine.Grant("g1", 15, day, null, null, null, source = "manual")
        val open = app.orbit.engine.Grant("g2", 811, day, null, null, "Geçici açma · Tam Kilitli",
            window = app.orbit.engine.TimeWindow(t("07:29"), t("21:00")), source = "manual")
        val r = rules(sabah).copy(
            modes = mapOf(sabah.id to sabah, sureli.id to sureli),
            sections = listOf(
                Section("s1", "p1", "Sabah Bölümü", t("06:20"), t("07:10"), null, false, SecRule.TIMED, 0, modeId = "ms"),
                Section("s2", "p1", "Tam Kilitli", t("07:10"), t("10:00"), 0, false, SecRule.BLOCKED, 1, kiosk = true),
                Section("s3", "p1", "Açık saatler", t("10:00"), t("21:00"), 0, false, SecRule.TIMED, 2, modeId = "mt"),
            ),
            grants = listOf(gift, open),
        )
        val e = RuleEngine(r)
        val s0 = e.snapshot(at(7, 30), DayUsage(day))
        assertTrue("açma süresiz olmamalı: kalan=${s0.remainingSeconds} mod=${s0.activeMode?.id}", s0.remainingSeconds in 1..15 * 60L)
        val u = use(e, DayUsage(day), "com.yt", at(7, 30), 15)
        val s1 = e.snapshot(at(7, 45), u)
        assertFalse("15 dk sonra kapanmalı: kalan=${s1.remainingSeconds}", e.verdict("com.yt", s1, u).allowed)
    }

    @Test
    fun lockUntilOpenFollowsSchedule() {
        // "Açık saatler başlayana kadar" kilidi 12:00'de verildi; o anki bitiş 17:00 kaydedildi ama program 16:00'da açılıyor
        val e = RuleEngine(rules(mode()))
        val c = app.orbit.engine.Command("c1", app.orbit.engine.CommandType.KIOSK_START, at(12).toInstant().toEpochMilli(),
            at(17).toInstant().toEpochMilli(), null, null, false, false, untilOpen = true)
        assertEquals(at(16).toInstant().toEpochMilli(), e.lockEnd(c))
        // Elle verilen saat (until_open yok) olduğu gibi kalır
        assertEquals(at(17).toInstant().toEpochMilli(), e.lockEnd(c.copy(untilOpen = false)))
        // Açık bölüm sürerken verilen kilit bir sonraki günün açılışına kadar sürer
        assertEquals(at(16).plusDays(1).toInstant().toEpochMilli(), e.lockEnd(c.copy(createdAt = at(17).toInstant().toEpochMilli())))
    }

    @Test
    fun taskRewardOpensClosedHours() {
        // 22:30 Tam Kilitli; çocuk testten 20 dk kazandı → telefon açılır, 20 dk sonra tekrar kapanır
        val reward = app.orbit.engine.Grant("t1", 20, day, null, null, "Unite 1",
            window = app.orbit.engine.TimeWindow(t("22:30"), t("23:59")), source = "task")
        val r = rules(mode()).copy(
            sections = listOf(
                Section("s3", "p1", "Açık saatler", t("10:00"), t("21:00"), 0, false, SecRule.TIMED, 2),
                Section("s4", "p1", "Tam Kilitli", t("21:00"), t("23:59"), 0, false, SecRule.BLOCKED, 3, kiosk = true),
            ),
            grants = listOf(reward),
        )
        val e = RuleEngine(r)
        val s0 = e.snapshot(at(22, 31), DayUsage(day))
        assertTrue("görev süresiyle açık olmalı", e.verdict("com.yt", s0, DayUsage(day)).allowed)
        val u = use(e, DayUsage(day), "com.yt", at(22, 31), 21)
        e.refreshSpent(u, day)
        val s1 = e.snapshot(at(22, 53), u)
        assertFalse("süre bitince kapanmalı", e.verdict("com.yt", s1, u).allowed)
        // Ebeveynin verdiği (manuel) süre kapalı saati açmaz
        val e2 = RuleEngine(r.copy(grants = listOf(reward.copy(source = "manual"))))
        assertFalse(e2.verdict("com.yt", e2.snapshot(at(22, 31), DayUsage(day)), DayUsage(day)).allowed)
    }
}
