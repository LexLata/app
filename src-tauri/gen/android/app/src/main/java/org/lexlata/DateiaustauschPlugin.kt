package org.lexlata

import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONArray
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit

@InvokeArg
class DateiauswahlArgumente {
    lateinit var ordner: String
    var dokumentgrenze: Long = 0
    var auswahlgrenze: Long = 0
}

@InvokeArg
class DateiausgabeArgumente {
    lateinit var datei: String
}

// Die gewöhnliche FileProvider-Konfiguration der App bleibt unabhängig.
class ExportFileProvider : FileProvider()

@TauriPlugin
class DateiaustauschPlugin(private val activity: Activity) : Plugin(activity) {
    private val arbeit = Executors.newSingleThreadExecutor()
    private val resolver get() = activity.contentResolver
    private val kontext = activity.applicationContext

    override fun load(webView: WebView) {
        Exportfreigaben.aktualisieren(kontext)
    }

    override fun onResume(activity: AppCompatActivity) {
        Exportfreigaben.aktualisieren(kontext)
    }

    @Command
    fun auswaehlen(invoke: Invoke) {
        starteDialog(invoke, Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }, "auswahlEmpfangen")
    }

    @ActivityCallback
    fun auswahlEmpfangen(invoke: Invoke, ergebnis: ActivityResult) {
        if (!dialogBestaetigt(invoke, ergebnis)) return
        arbeit.execute {
            try {
                val argumente = invoke.parseArgs(DateiauswahlArgumente::class.java)
                val auswahl = ausgewaehlteUris(ergebnis.data)
                if (auswahl.isEmpty()) throw IOException("Leere Dokumentauswahl")
                val dateien = JSONArray()
                var verbleibend = argumente.auswahlgrenze
                for ((nummer, uri) in auswahl.withIndex()) {
                    val name = dokumentname(uri)
                    val ziel = File(argumente.ordner, nummer.toString())
                    val eingang = resolver.openInputStream(uri) ?: throw IOException("Kein Lesestream")
                    val groesse = eingang.use { quelle ->
                        ziel.outputStream().use { ausgang ->
                            kopiereBegrenzt(quelle, ausgang, minOf(argumente.dokumentgrenze, verbleibend))
                        }
                    }
                    verbleibend -= groesse
                    dateien.put(JSObject().put("name", name).put("groesse", groesse))
                }
                invoke.resolve(status("ausgewaehlt").put("dateien", dateien))
            } catch (_: DokumentgrenzeUeberschritten) {
                scheitern(invoke, "Die Dateiauswahl überschreitet die zulässige Größe.")
            } catch (_: Exception) {
                scheitern(invoke, "Die ausgewählten Dokumente konnten nicht gelesen werden.")
            }
        }
    }

    @Command
    fun speichern(invoke: Invoke) {
        val datei = File(invoke.parseArgs(DateiausgabeArgumente::class.java).datei)
        starteDialog(invoke, Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = medientyp(datei)
            putExtra(Intent.EXTRA_TITLE, datei.name)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }, "speicherzielEmpfangen")
    }

    @ActivityCallback
    fun speicherzielEmpfangen(invoke: Invoke, ergebnis: ActivityResult) {
        if (!dialogBestaetigt(invoke, ergebnis)) return
        arbeit.execute {
            var ziel: Uri? = null
            try {
                val datei = File(invoke.parseArgs(DateiausgabeArgumente::class.java).datei)
                val uri = contentUri(ergebnis.data?.data)
                ziel = uri
                val ausgang = resolver.openOutputStream(uri, "wt") ?: throw IOException("Kein Schreibstream")
                ausgang.use { datei.inputStream().use { quelle -> quelle.copyTo(it) } }
                invoke.resolve(status("gespeichert"))
            } catch (_: Exception) {
                // ACTION_CREATE_DOCUMENT liefert ein neu angelegtes Dokument.
                // Manche Anbieter unterstützen Löschen nicht; der Fehler bleibt sichtbar.
                ziel?.let { runCatching { DocumentsContract.deleteDocument(resolver, it) } }
                scheitern(invoke, "Der Dokumentanbieter konnte den Export nicht speichern.")
            }
        }
    }

    @Command
    fun teilen(invoke: Invoke) {
        Exportfreigaben.arbeit.execute {
            var vorgangsordner: File? = null
            try {
                val datei = File(invoke.parseArgs(DateiausgabeArgumente::class.java).datei)
                val ordner = File(Exportfreigaben.ordner(kontext), UUID.randomUUID().toString())
                if (!ordner.mkdirs()) throw IOException("Kein Freigabeordner")
                vorgangsordner = ordner
                val freigabe = datei.copyTo(File(ordner, datei.name))
                val uri = freigabeUri(kontext, freigabe)
                val teilen = Intent(Intent.ACTION_SEND).apply {
                    type = medientyp(freigabe)
                    putExtra(Intent.EXTRA_STREAM, uri)
                    clipData = ClipData.newRawUri(freigabe.name, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                uebergibAnAndroid(invoke, teilen, ordner)
            } catch (_: Exception) {
                vorgangsordner?.let { freigabeEntfernen(kontext, it) }
                scheitern(invoke, "Die Datei konnte nicht zum Teilen bereitgestellt werden.")
            } finally {
                Exportfreigaben.aktualisieren(kontext)
            }
        }
    }

    private fun uebergibAnAndroid(invoke: Invoke, teilen: Intent, ordner: File) {
        // Der Freigabearbeiter wartet auf die kurze Übergabe im UI-Thread. So
        // kann eine Bereinigung weder die Kopie noch ihre Übergabe überholen.
        val uebergabe = FutureTask<Boolean> {
            if (!verfuegbar()) return@FutureTask false
            if (!ordner.setLastModified(System.currentTimeMillis())) {
                throw IOException("Kein Zeitpunkt für die Freigabe gespeichert")
            }
            activity.startActivity(Intent.createChooser(teilen, null))
            true
        }
        try {
            activity.runOnUiThread(uebergabe)
            if (uebergabe.get()) {
                // Nur der Start der Systemübergabe ist hier bestätigt.
                invoke.resolve(status("uebergeben"))
            } else {
                freigabeEntfernen(kontext, ordner)
                invoke.resolve(status("abgebrochen"))
            }
        } catch (_: Exception) {
            freigabeEntfernen(kontext, ordner)
            scheitern(invoke, "Android konnte die Datei nicht zum Teilen übernehmen.")
        }
    }

    private fun starteDialog(invoke: Invoke, intent: Intent, rueckruf: String) {
        activity.runOnUiThread {
            try {
                if (!verfuegbar()) {
                    invoke.resolve(status("abgebrochen"))
                } else {
                    startActivityForResult(invoke, intent, rueckruf)
                }
            } catch (_: Exception) {
                scheitern(invoke, "Android konnte den Dateidialog nicht öffnen.")
            }
        }
    }

    private fun dialogBestaetigt(invoke: Invoke, ergebnis: ActivityResult): Boolean {
        return when (ergebnis.resultCode) {
            Activity.RESULT_OK -> true
            Activity.RESULT_CANCELED -> {
                invoke.resolve(status("abgebrochen"))
                false
            }
            else -> {
                scheitern(invoke, "Der Dateidialog ist fehlgeschlagen.")
                false
            }
        }
    }

    private fun ausgewaehlteUris(daten: Intent?): Set<Uri> {
        val clips = daten?.clipData
        return if (clips == null) {
            setOf(contentUri(daten?.data))
        } else {
            (0 until clips.itemCount).mapTo(linkedSetOf()) { contentUri(clips.getItemAt(it).uri) }
        }
    }

    private fun contentUri(uri: Uri?): Uri {
        if (uri == null || uri.scheme != "content") throw IOException("Kein Dokumentanbieter")
        return uri
    }

    private fun dokumentname(uri: Uri): String {
        return resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }?.take(1024) ?: "Dokument"
    }

    private fun verfuegbar(): Boolean =
        !activity.isFinishing && !activity.isDestroyed &&
            (activity as? MainActivity)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true

    private fun medientyp(datei: File): String =
        if (datei.extension == "zip") "application/zip" else "application/xml"

    private fun status(wert: String): JSObject = JSObject().put("status", wert)

    private fun scheitern(invoke: Invoke, fehler: String) {
        invoke.resolve(status("fehlgeschlagen").put("fehler", fehler))
    }
}

private object Exportfreigaben {
    // Ein Arbeiter und ein Timer je App-Prozess, auch bei Activity-Neustarts.
    val arbeit = ScheduledThreadPoolExecutor(1).apply { removeOnCancelPolicy = true }
    private var timer: ScheduledFuture<*>? = null

    fun ordner(kontext: Context) = File(kontext.cacheDir, "geteilte-exporte")

    fun aktualisieren(kontext: Context) {
        arbeit.execute { bereinigenUndPlanen(kontext) }
    }

    private fun bereinigenUndPlanen(kontext: Context) {
        timer?.cancel(false)
        val naechsterAblauf = bereinigeExportfreigaben(ordner(kontext), System.currentTimeMillis()) {
            freigabeEntfernen(kontext, it)
        }
        timer = naechsterAblauf?.let { ablauf ->
            arbeit.schedule(
                Runnable { bereinigenUndPlanen(kontext) },
                (ablauf - System.currentTimeMillis()).coerceAtLeast(0),
                TimeUnit.MILLISECONDS,
            )
        }
    }
}

private fun freigabeEntfernen(kontext: Context, ordner: File) {
    ordner.listFiles()?.forEach { datei ->
        runCatching { kontext.revokeUriPermission(freigabeUri(kontext, datei), Intent.FLAG_GRANT_READ_URI_PERMISSION) }
    }
    ordner.deleteRecursively()
}

private fun freigabeUri(kontext: Context, datei: File): Uri =
    FileProvider.getUriForFile(kontext, "${kontext.packageName}.exporte", datei)

internal class DokumentgrenzeUeberschritten : IOException()

internal fun kopiereBegrenzt(quelle: InputStream, ziel: OutputStream, grenze: Long): Long {
    val puffer = ByteArray(64 * 1024)
    var geschrieben = 0L
    while (true) {
        val laenge = quelle.read(puffer)
        if (laenge < 0) return geschrieben
        if (laenge > grenze - geschrieben) throw DokumentgrenzeUeberschritten()
        ziel.write(puffer, 0, laenge)
        geschrieben += laenge
    }
}
