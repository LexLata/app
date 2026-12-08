package org.lexlata

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ExportfreigabeFristTest {
    @get:Rule
    val temporaer = TemporaryFolder()

    @Test
    fun freigabeLaeuftNachNeustartNurNochEineStunde() {
        val kopie = temporaer.newFolder("freigabe")
        val uebergabe = 1_800_000_000_000L
        val stunde = 3_600_000L
        assertTrue(kopie.setLastModified(uebergabe))

        val beimNeustart = uebergabe + 23 * stunde
        val ablauf = bereinigeExportfreigaben(temporaer.root, beimNeustart) { it.deleteRecursively() }
        assertEquals(beimNeustart + stunde, ablauf)
        assertTrue(kopie.exists())
        assertEquals(uebergabe, kopie.lastModified())

        val verbleibend = bereinigeExportfreigaben(temporaer.root, checkNotNull(ablauf)) {
            it.deleteRecursively()
        }
        assertFalse(kopie.exists())
        assertNull(verbleibend)
    }

    @Test
    fun bereinigtBeimStartAbgelaufeneKopienUndPlantDieNaechste() {
        val alt = temporaer.newFolder("abgelaufen")
        val frueher = temporaer.newFolder("frueher")
        val spaeter = temporaer.newFolder("spaeter")
        val jetzt = 1_800_000_000_000L
        val stunde = 3_600_000L
        assertTrue(alt.setLastModified(jetzt - 25 * stunde))
        assertTrue(frueher.setLastModified(jetzt - 20 * stunde))
        assertTrue(spaeter.setLastModified(jetzt - 12 * stunde))

        val ablauf = bereinigeExportfreigaben(temporaer.root, jetzt) { it.deleteRecursively() }
        assertFalse(alt.exists())
        assertTrue(frueher.exists())
        assertTrue(spaeter.exists())
        assertEquals(jetzt + 4 * stunde, ablauf)
    }
}
