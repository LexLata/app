// Sichere Abbildung von Dokument-IDs des Android-Dokumentanbieters auf reale
// Pfade im LexLata-Datenordner samt aller Dateioperationen. Bewusst ohne
// Android-Abhängigkeit (nur java.io), damit die Grenzprüfungen als JVM-Unit-Tests
// laufen (src/test/java/.../DatenordnerDokumenteTest.kt).
//
// Sicherheitsvertrag: Jede ID wird segmentweise geprüft (keine leeren Segmente,
// kein "." / "..", keine Nullzeichen), auf dem Weg dorthin darf kein
// symbolischer Link liegen, und der kanonische Pfad muss innerhalb der Basis
// liegen. Prüfung und Zugriff laufen unter einer gemeinsamen Sperre, damit
// konkurrierende Provider-Operationen (Umbenennen/Verschieben) zwischen Prüfung
// und Zugriff keinen anderen Ort unterschieben. Links werden nie angelegt,
// nie aufgelistet und beim Löschen nie verfolgt.
package org.lexlata.datenordner

import java.io.File
import java.io.FileNotFoundException

/** Ordnername unterhalb des App-Datenverzeichnisses; muss `app_daten_basis_pfad` (lib.rs) entsprechen. */
const val DATENORDNER_NAME = "LexLata"

/** Dokument-ID der virtuellen Wurzel; Kinder: "LexLata/<relativer/pfad>". */
const val WURZEL_ID = DATENORDNER_NAME

/** Abgelehnter oder nicht möglicher Zugriff; DocumentsProvider erwartet FileNotFoundException. */
class UnzulaessigerZugriff(grund: String) : FileNotFoundException(grund)

/** Zulässige Öffnungsmodi gemäß DocumentsProvider.openDocument. */
enum class OeffnungsModus(
  val lesen: Boolean,
  val schreiben: Boolean,
  val abschneiden: Boolean,
  val anhaengen: Boolean,
) {
  LESEN(true, false, false, false),
  SCHREIBEN(false, true, true, false),
  ANHAENGEN(false, true, false, true),
  LESEN_SCHREIBEN(true, true, false, false),
  LESEN_SCHREIBEN_ABSCHNEIDEN(true, true, true, false);

  companion object {
    fun aus(modus: String): OeffnungsModus = when (modus) {
      "r" -> LESEN
      "w", "wt" -> SCHREIBEN
      "wa" -> ANHAENGEN
      "rw" -> LESEN_SCHREIBEN
      "rwt" -> LESEN_SCHREIBEN_ABSCHNEIDEN
      else -> throw UnzulaessigerZugriff("Ungültiger Öffnungsmodus")
    }
  }
}

class DatenordnerDokumente(
  private val basis: File,
  private val istSymbolischerLink: (File) -> Boolean,
) {
  private val sperre = Any()

  /** Führt Prüfung und Zugriff atomar gegenüber anderen Provider-Operationen aus. */
  fun <T> gesperrt(block: () -> T): T = synchronized(sperre) { block() }

  fun istWurzel(id: String): Boolean = id == WURZEL_ID

  /** Bildet eine ID auf einen Pfad ab, ohne Existenz vorauszusetzen. */
  fun pfadFuer(id: String): File {
    val segmente = segmenteAus(id)
    pruefeBasis()
    var datei = basis
    for (segment in segmente) {
      datei = File(datei, segment)
      if (istSymbolischerLink(datei)) throw UnzulaessigerZugriff("Symbolischer Link")
    }
    val kanonischeBasis = basis.canonicalPath
    val kanonisch = datei.canonicalPath
    if (kanonisch != kanonischeBasis && !kanonisch.startsWith(kanonischeBasis + File.separator)) {
      throw UnzulaessigerZugriff("Außerhalb des Datenordners")
    }
    return datei
  }

  fun idFuer(datei: File): String {
    val relativ = datei.relativeTo(basis).invariantSeparatorsPath
    return if (relativ.isEmpty()) WURZEL_ID else "$WURZEL_ID/$relativ"
  }

  /** Vorhandenes Dokument (Datei oder Ordner); die Wurzel wird bei Bedarf angelegt. */
  fun vorhanden(id: String): File {
    if (istWurzel(id)) {
      pruefeBasis()
      basis.mkdirs()
    }
    val datei = pfadFuer(id)
    if (!datei.isFile && !datei.isDirectory) throw UnzulaessigerZugriff("Dokument fehlt")
    return datei
  }

  fun kinder(elternId: String): List<File> {
    val ordner = vorhanden(elternId)
    if (!ordner.isDirectory) throw UnzulaessigerZugriff("Kein Ordner")
    return (ordner.listFiles() ?: emptyArray())
      .filter { !istSymbolischerLink(it) && (it.isFile || it.isDirectory) }
      .sortedBy { it.name }
  }

  /** Echte Nachfahrenbeziehung; beide IDs müssen gültig sein. */
  fun istNachfahre(elternId: String, id: String): Boolean {
    segmenteAus(elternId)
    segmenteAus(id)
    return id.startsWith("$elternId/")
  }

  fun zumOeffnen(id: String): File {
    val datei = vorhanden(id)
    if (!datei.isFile) throw UnzulaessigerZugriff("Keine Datei")
    return datei
  }

  /** Legt Datei oder Ordner an; bei Namensgleichheit eindeutiger Name "Name (n).ext". */
  fun anlegen(elternId: String, name: String, ordner: Boolean): String {
    pruefeName(name)
    val eltern = vorhanden(elternId)
    if (!eltern.isDirectory) throw UnzulaessigerZugriff("Kein Ordner")
    val ziel = eindeutig(eltern, name)
    val angelegt = if (ordner) ziel.mkdir() else ziel.createNewFile()
    if (!angelegt) throw UnzulaessigerZugriff("Anlegen fehlgeschlagen")
    return idFuer(ziel)
  }

  fun umbenennen(id: String, neuerName: String): String {
    pruefeNichtWurzel(id)
    pruefeName(neuerName)
    val quelle = vorhanden(id)
    val ziel = File(quelle.parentFile, neuerName)
    if (ziel.name == quelle.name) return id
    pruefeFrei(ziel)
    if (!quelle.renameTo(ziel)) throw UnzulaessigerZugriff("Umbenennen fehlgeschlagen")
    return idFuer(ziel)
  }

  fun verschieben(id: String, quellElternId: String, zielElternId: String): String {
    pruefeNichtWurzel(id)
    val quelle = vorhanden(id)
    if (idFuer(quelle.parentFile!!) != quellElternId) throw UnzulaessigerZugriff("Falscher Elternordner")
    if (zielElternId == id || istNachfahre(id, zielElternId)) {
      throw UnzulaessigerZugriff("Ziel innerhalb der Quelle")
    }
    val zielOrdner = vorhanden(zielElternId)
    if (!zielOrdner.isDirectory) throw UnzulaessigerZugriff("Kein Ordner")
    val ziel = File(zielOrdner, quelle.name)
    pruefeFrei(ziel)
    if (!quelle.renameTo(ziel)) throw UnzulaessigerZugriff("Verschieben fehlgeschlagen")
    return idFuer(ziel)
  }

  fun loeschen(id: String) {
    pruefeNichtWurzel(id)
    loescheOhneLinks(vorhanden(id))
  }

  private fun loescheOhneLinks(datei: File) {
    if (!istSymbolischerLink(datei) && datei.isDirectory) {
      (datei.listFiles() ?: emptyArray()).forEach { loescheOhneLinks(it) }
    }
    if (!datei.delete()) throw UnzulaessigerZugriff("Löschen fehlgeschlagen")
  }

  private fun eindeutig(eltern: File, name: String): File {
    var ziel = File(eltern, name)
    if (!existiert(ziel)) return ziel
    val punkt = name.lastIndexOf('.')
    val stamm = if (punkt > 0) name.substring(0, punkt) else name
    val endung = if (punkt > 0) name.substring(punkt) else ""
    for (n in 1..999) {
      val kandidat = "$stamm ($n)$endung"
      pruefeName(kandidat)
      ziel = File(eltern, kandidat)
      if (!existiert(ziel)) return ziel
    }
    throw UnzulaessigerZugriff("Kein freier Name")
  }

  /** Existenz ohne Linkverfolgung (auch defekte Links belegen den Namen). */
  private fun existiert(datei: File): Boolean = datei.exists() || istSymbolischerLink(datei)

  private fun pruefeFrei(ziel: File) {
    if (existiert(ziel)) throw UnzulaessigerZugriff("Ziel existiert bereits")
  }

  private fun pruefeNichtWurzel(id: String) {
    if (istWurzel(id)) throw UnzulaessigerZugriff("Wurzel nicht änderbar")
  }

  private fun pruefeBasis() {
    if (istSymbolischerLink(basis)) throw UnzulaessigerZugriff("Datenordner ist ein Link")
  }

  private fun segmenteAus(id: String): List<String> {
    if (id == WURZEL_ID) return emptyList()
    if (!id.startsWith("$WURZEL_ID/")) throw UnzulaessigerZugriff("Ungültige Dokument-ID")
    val segmente = id.substring(WURZEL_ID.length + 1).split('/')
    segmente.forEach { pruefeName(it) }
    return segmente
  }

  companion object {
    /** Gültiger einzelner Datei- oder Ordnername. */
    fun pruefeName(name: String) {
      val gueltig = name.isNotEmpty() &&
        name != "." && name != ".." &&
        !name.contains('/') && !name.contains('\u0000') &&
        name.toByteArray(Charsets.UTF_8).size <= 255
      if (!gueltig) throw UnzulaessigerZugriff("Ungültiger Name")
    }
  }
}
