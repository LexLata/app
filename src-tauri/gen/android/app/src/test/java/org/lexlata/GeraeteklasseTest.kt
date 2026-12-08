package org.lexlata

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GeraeteklasseTest {
    @Test
    fun kurzeSeiteErreichtTabletGrenzeGenauBei600Dp() {
        assertEquals(Geraeteklasse.HANDY, klassifiziereDisplay(1199, 1900, 2f))
        assertEquals(Geraeteklasse.TABLET, klassifiziereDisplay(1200, 1900, 2f))
        assertEquals(Geraeteklasse.TABLET, klassifiziereDisplay(1900, 1200, 2f))
        assertEquals(Geraeteklasse.HANDY, klassifiziereDisplay(1200, 1900, 2.5f))
    }

    @Test
    fun unbrauchbareDisplayMasseErgebenKeineKlasse() {
        assertNull(klassifiziereDisplay(0, 1900, 2f))
        assertNull(klassifiziereDisplay(1200, -1, 2f))
        assertNull(klassifiziereDisplay(1200, 1900, 0f))
        assertNull(klassifiziereDisplay(1200, 1900, Float.NaN))
        assertNull(klassifiziereDisplay(1200, 1900, Float.POSITIVE_INFINITY))
    }
}
