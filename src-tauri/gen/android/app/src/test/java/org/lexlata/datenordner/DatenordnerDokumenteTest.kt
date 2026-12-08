// JVM-Unit-Tests der Pfadgrenzen und Dateioperationen des Android-Dokumentanbieters
// (ohne Gerät: `./gradlew :app:testDebugUnitTest` in src-tauri/gen/android).
package org.lexlata.datenordner

import java.io.File
import java.nio.file.Files
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class DatenordnerDokumenteTest {
  @get:Rule val tmp = TemporaryFolder()

  private lateinit var appDaten: File
  private lateinit var basis: File
  private lateinit var dokumente: DatenordnerDokumente

  @Before
  fun vorbereiten() {
    appDaten = tmp.newFolder("appdaten")
    basis = File(appDaten, DATENORDNER_NAME).apply { mkdirs() }
    // Private Geschwister wie bei Android (WebView-LocalStorage, Einstellungen).
    File(appDaten, "app_webview/Default/Local Storage").mkdirs()
    File(appDaten, "shared_prefs").mkdirs()
    File(appDaten, "geheim.txt").writeText("privat")
    File(basis, "gesetze").mkdirs()
    File(basis, "gesetze/bgb.xml").writeText("<gesetz/>")
    dokumente = DatenordnerDokumente(basis) { Files.isSymbolicLink(it.toPath()) }
  }

  private fun abgelehnt(block: () -> Unit) {
    try {
      block()
      fail("Zugriff hätte abgelehnt werden müssen")
    } catch (e: UnzulaessigerZugriff) {
      // erwartet
    }
  }

  @Test
  fun bildetIdsUndPfadeUmkehrbarAb() {
    assertEquals(basis, dokumente.vorhanden(WURZEL_ID))
    assertEquals(File(basis, "gesetze/bgb.xml"), dokumente.vorhanden("LexLata/gesetze/bgb.xml"))
    assertEquals("LexLata/gesetze/bgb.xml", dokumente.idFuer(File(basis, "gesetze/bgb.xml")))
    assertEquals(WURZEL_ID, dokumente.idFuer(basis))
  }

  @Test
  fun lehntUngueltigeUndManipulierteIdsAb() {
    listOf(
      "", "/", "/etc/passwd", "LexLata/..", "LexLata/../geheim.txt", "LexLata/gesetze/../../geheim.txt",
      "LexLata/./gesetze", "LexLata//gesetze", "LexLata/", "LexLata/gesetze/", "LexLataX/a",
      "../LexLata", "app_webview", "LexLata/a\u0000b", "lexlata/gesetze",
    ).forEach { id -> abgelehnt { dokumente.pfadFuer(id) } }
  }

  @Test
  fun lehntSymbolischeLinksAufDemWegUndAmEndeAb() {
    Files.createSymbolicLink(File(basis, "ausbruch").toPath(), appDaten.toPath())
    Files.createSymbolicLink(File(basis, "datei").toPath(), File(appDaten, "geheim.txt").toPath())
    abgelehnt { dokumente.vorhanden("LexLata/ausbruch") }
    abgelehnt { dokumente.vorhanden("LexLata/ausbruch/geheim.txt") }
    abgelehnt { dokumente.zumOeffnen("LexLata/datei") }
    abgelehnt { dokumente.anlegen("LexLata/ausbruch", "neu.xml", false) }
    abgelehnt { dokumente.verschieben("LexLata/gesetze/bgb.xml", "LexLata/gesetze", "LexLata/ausbruch") }
    assertEquals(listOf("gesetze"), dokumente.kinder(WURZEL_ID).map { it.name })
    assertFalse(File(appDaten, "neu.xml").exists())
  }

  @Test
  fun lehntDatenordnerAlsLinkAb() {
    basis.deleteRecursively()
    Files.createSymbolicLink(basis.toPath(), appDaten.toPath())
    abgelehnt { dokumente.vorhanden(WURZEL_ID) }
    abgelehnt { dokumente.kinder(WURZEL_ID) }
  }

  @Test
  fun loeschtLinksOhneSieZuVerfolgen() {
    File(basis, "ordner").mkdirs()
    Files.createSymbolicLink(File(basis, "ordner/link").toPath(), appDaten.toPath())
    dokumente.loeschen("LexLata/ordner")
    assertFalse(File(basis, "ordner").exists())
    assertTrue(File(appDaten, "geheim.txt").exists())
    assertTrue(File(appDaten, "shared_prefs").isDirectory)
  }

  @Test
  fun legtDateienUndOrdnerMitEindeutigemNamenAn() {
    assertEquals("LexLata/gesetze/neu.xml", dokumente.anlegen("LexLata/gesetze", "neu.xml", false))
    assertEquals("LexLata/gesetze/neu (1).xml", dokumente.anlegen("LexLata/gesetze", "neu.xml", false))
    assertEquals("LexLata/sicherung", dokumente.anlegen(WURZEL_ID, "sicherung", true))
    assertTrue(File(basis, "sicherung").isDirectory)
    listOf("", ".", "..", "a/b", "../x", "a\u0000", "x".repeat(256)).forEach { name ->
      abgelehnt { dokumente.anlegen(WURZEL_ID, name, false) }
    }
    abgelehnt { dokumente.anlegen("LexLata/gesetze/bgb.xml", "kind.xml", false) }
  }

  @Test
  fun benenntInnerhalbDesOrdnersUm() {
    assertEquals("LexLata/gesetze/neu.xml", dokumente.umbenennen("LexLata/gesetze/bgb.xml", "neu.xml"))
    assertEquals("<gesetz/>", File(basis, "gesetze/neu.xml").readText())
    File(basis, "gesetze/belegt.xml").writeText("x")
    abgelehnt { dokumente.umbenennen("LexLata/gesetze/neu.xml", "belegt.xml") }
    abgelehnt { dokumente.umbenennen("LexLata/gesetze/neu.xml", "../../geheim.txt") }
    abgelehnt { dokumente.umbenennen("LexLata/gesetze/neu.xml", "..") }
    assertEquals("x", File(basis, "gesetze/belegt.xml").readText())
  }

  @Test
  fun wurzelIstNichtLoeschUmbenennOderVerschiebbar() {
    abgelehnt { dokumente.loeschen(WURZEL_ID) }
    abgelehnt { dokumente.umbenennen(WURZEL_ID, "anders") }
    abgelehnt { dokumente.verschieben(WURZEL_ID, WURZEL_ID, "LexLata/gesetze") }
    assertTrue(basis.isDirectory)
  }

  @Test
  fun verschiebtNurInnerhalbDerWurzel() {
    File(basis, "archiv").mkdirs()
    assertEquals(
      "LexLata/archiv/bgb.xml",
      dokumente.verschieben("LexLata/gesetze/bgb.xml", "LexLata/gesetze", "LexLata/archiv"),
    )
    abgelehnt { dokumente.verschieben("LexLata/archiv/bgb.xml", "LexLata/gesetze", WURZEL_ID) }
    abgelehnt { dokumente.verschieben("LexLata/archiv", WURZEL_ID, "LexLata/archiv") }
    File(basis, "archiv/unter").mkdirs()
    abgelehnt { dokumente.verschieben("LexLata/archiv", WURZEL_ID, "LexLata/archiv/unter") }
    abgelehnt { dokumente.verschieben("LexLata/archiv/bgb.xml", "LexLata/archiv", "LexLata/..") }
    File(basis, "gesetze/bgb.xml").writeText("anderes")
    abgelehnt { dokumente.verschieben("LexLata/archiv/bgb.xml", "LexLata/archiv", "LexLata/gesetze") }
    assertEquals("anderes", File(basis, "gesetze/bgb.xml").readText())
  }

  @Test
  fun oeffnetNurVorhandeneDateienUndPrueftModi() {
    assertEquals(File(basis, "gesetze/bgb.xml"), dokumente.zumOeffnen("LexLata/gesetze/bgb.xml"))
    abgelehnt { dokumente.zumOeffnen("LexLata/gesetze") }
    abgelehnt { dokumente.zumOeffnen("LexLata/fehlt.xml") }
    assertEquals(OeffnungsModus.SCHREIBEN, OeffnungsModus.aus("wt"))
    assertTrue(OeffnungsModus.aus("w").abschneiden)
    assertTrue(OeffnungsModus.aus("wa").anhaengen)
    assertFalse(OeffnungsModus.aus("r").schreiben)
    listOf("", "x", "rwx", "R").forEach { abgelehnt { OeffnungsModus.aus(it) } }
  }

  @Test
  fun erkenntNachfahrenNurInnerhalbGueltigerIds() {
    assertTrue(dokumente.istNachfahre(WURZEL_ID, "LexLata/gesetze/bgb.xml"))
    assertFalse(dokumente.istNachfahre("LexLata/gesetze", "LexLata/gesetzeX"))
    assertFalse(dokumente.istNachfahre("LexLata/gesetze", "LexLata/gesetze"))
    abgelehnt { dokumente.istNachfahre(WURZEL_ID, "LexLata/../geheim.txt") }
  }

  @Test
  fun konkurrierendeOperationenBleibenInDerWurzel() {
    // Parallel: Ordner hin- und herverschieben, darin anlegen, umbenennen und
    // löschen. Danach darf außerhalb der Basis nichts entstanden sein.
    File(basis, "a").mkdirs()
    File(basis, "b").mkdirs()
    val threads = 4
    val runden = 200
    val pool = Executors.newFixedThreadPool(threads)
    val start = CyclicBarrier(threads)
    repeat(threads) { nummer ->
      pool.submit {
        start.await()
        repeat(runden) { runde ->
          try {
            when ((nummer + runde) % 4) {
              0 -> dokumente.gesperrt { dokumente.verschieben("LexLata/a", WURZEL_ID, "LexLata/b") }
              1 -> dokumente.gesperrt { dokumente.verschieben("LexLata/b/a", "LexLata/b", WURZEL_ID) }
              2 -> dokumente.gesperrt { dokumente.anlegen("LexLata/a", "d$nummer.xml", false) }
              else -> dokumente.gesperrt {
                dokumente.kinder("LexLata/a").forEach { dokumente.loeschen(dokumente.idFuer(it)) }
              }
            }
          } catch (e: UnzulaessigerZugriff) {
            // erwartet, wenn ein anderer Thread den Ordner gerade verschoben hat
          }
        }
      }
    }
    pool.shutdown()
    assertTrue(pool.awaitTermination(30, TimeUnit.SECONDS))
    val ausserhalb = appDaten.walkTopDown()
      .filter { it.isFile && !it.canonicalPath.startsWith(basis.canonicalPath + File.separator) }
      .map { it.relativeTo(appDaten).path }
      .toSet()
    assertEquals(setOf("geheim.txt"), ausserhalb)
  }
}
