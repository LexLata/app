package org.lexlata

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class DateiaustauschTest {
    @Test
    fun streamOhneGroessenangabeWirdBisZurGrenzeGelesen() {
        val daten = ByteArray(70_000) { it.toByte() }
        val ziel = ByteArrayOutputStream()
        assertEquals(70_000L, kopiereBegrenzt(ByteArrayInputStream(daten), ziel, 70_000))
        assertArrayEquals(daten, ziel.toByteArray())
    }

    @Test
    fun streamUeberDerGrenzeWirdNichtWeiterGeschrieben() {
        val ziel = ByteArrayOutputStream()
        assertThrows(DokumentgrenzeUeberschritten::class.java) {
            kopiereBegrenzt(ByteArrayInputStream(ByteArray(70_001)), ziel, 70_000)
        }
        assertEquals(65_536, ziel.size())
    }

    @Test
    fun providerfehlerWirdWeitergegeben() {
        val eingang = object : InputStream() {
            override fun read(): Int = throw IOException("Provider ausgefallen")
        }
        val ziel = ByteArrayOutputStream()
        assertThrows(IOException::class.java) {
            kopiereBegrenzt(eingang, ziel, 70_000)
        }
        assertEquals(0, ziel.size())
    }
}
