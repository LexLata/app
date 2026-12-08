package org.lexlata

import android.system.Os
import androidx.core.content.FileProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ExportFileProviderTest {
    @Test
    fun uriErlaubtNurDateienImFreigabeordner() {
        val kontext = InstrumentationRegistry.getInstrumentation().targetContext
        val autoritaet = "${kontext.packageName}.exporte"
        val basis = File(kontext.cacheDir, "geteilte-exporte").apply { mkdirs() }
        val freigabe = File.createTempFile("export-", ".xml", basis)
        val fremd = File.createTempFile("privat-", ".xml", kontext.cacheDir)
        val link = File(basis, "${freigabe.name}.link")
        try {
            val daten = "<gesetz/>".toByteArray()
            freigabe.writeBytes(daten)
            val uri = FileProvider.getUriForFile(kontext, autoritaet, freigabe)
            assertEquals("content", uri.scheme)
            assertEquals(autoritaet, uri.authority)
            val gelesen = kontext.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
            assertArrayEquals(daten, gelesen)

            assertThrows(IllegalArgumentException::class.java) {
                FileProvider.getUriForFile(kontext, autoritaet, fremd)
            }
            Os.symlink(fremd.absolutePath, link.absolutePath)
            assertThrows(IllegalArgumentException::class.java) {
                FileProvider.getUriForFile(kontext, autoritaet, link)
            }
        } finally {
            link.delete()
            freigabe.delete()
            fremd.delete()
        }
    }
}
