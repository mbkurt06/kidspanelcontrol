package app.orbit

import app.orbit.data.MathEval
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MathEvalTest {
    @Test fun numbers() {
        assertEquals(-2.0, MathEval.eval("3/7 + 6/7 · 3 - 5")!!, 1e-9)
        assertEquals(25.0, MathEval.eval("(3,6 + 7 · 0,2) : (1 - 0,8)")!!, 1e-9)
        assertEquals(0.25, MathEval.eval("(1/4 - (0,5 - 3/4))^2")!!, 1e-9)
        assertEquals(-9.0, MathEval.eval("-3^2")!!, 1e-9)
        assertTrue(MathEval.sameNumber("1,5", "3/2"))
        assertTrue(MathEval.sameNumber("3/2", "1,5"))
        assertTrue(MathEval.sameNumber("-0.25", "-1/4"))
        assertFalse(MathEval.sameNumber("1,4", "3/2"))
    }

    @Test fun terms() {
        assertTrue(MathEval.sameTerm("-2t+3", "-2t + 3"))
        assertTrue(MathEval.sameTerm("3 - 2t", "-2t + 3"))
        assertTrue(MathEval.sameTerm("3,5a+0,25", "3,5a + 0,25"))
        assertTrue(MathEval.sameTerm("5/4x + 1/6", "5/4 x + 1/6"))
        assertTrue(MathEval.sameTerm("5(2x+3)", "5 · (2x + 3)"))
        assertTrue(MathEval.sameTerm("2*x", "2x"))
        assertFalse(MathEval.sameTerm("2x+3", "2x - 3"))
        assertFalse(MathEval.sameTerm("2y+3", "2x + 3"))
        assertTrue(MathEval.factored("5(2x+3)", "5"))
        assertTrue(MathEval.factored("5 · (2x + 3)", "5"))
        assertFalse(MathEval.factored("10x+15", "5"))
    }
}
