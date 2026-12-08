// Android-DocumentsProvider: zeigt den privaten LexLata-Datenordner
// (Context.dataDir/LexLata, dieselbe Basis wie `app_daten_basis_pfad` in lib.rs)
// als Wurzel „LexLata“ in der Systemdateiauswahl. Zusätzliche Zugriffsschicht,
// die gemeinsame Persistenz bleibt pfadbasiert. Alle Pfadprüfungen und
// Dateioperationen liegen in DatenordnerDokumente; hier nur Android-Anbindung
// (Cursor, Dateideskriptoren, Änderungsbenachrichtigungen). Registrierung im
// AndroidManifest.xml (MANAGE_DOCUMENTS, DOCUMENTS_PROVIDER).
package org.lexlata.datenordner

import android.content.Context
import android.content.pm.ProviderInfo
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract.Document
import android.provider.DocumentsContract.Root
import android.provider.DocumentsContract
import android.provider.DocumentsProvider
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.webkit.MimeTypeMap
import org.lexlata.R
import java.io.File

class DatenordnerDokumentanbieter : DocumentsProvider() {
  private lateinit var authority: String
  private lateinit var dokumente: DatenordnerDokumente

  override fun attachInfo(context: Context, info: ProviderInfo) {
    authority = info.authority
    super.attachInfo(context, info)
  }

  override fun onCreate(): Boolean {
    val basis = File(context!!.dataDir, DATENORDNER_NAME)
    dokumente = DatenordnerDokumente(basis, ::istSymbolischerLink)
    return true
  }

  override fun queryRoots(projection: Array<out String>?): Cursor {
    val cursor = MatrixCursor(projection ?: STANDARD_WURZELSPALTEN)
    cursor.newRow().apply {
      add(Root.COLUMN_ROOT_ID, WURZEL_ID)
      add(Root.COLUMN_DOCUMENT_ID, WURZEL_ID)
      add(Root.COLUMN_TITLE, context!!.getString(R.string.datenordner_wurzel_titel))
      add(Root.COLUMN_ICON, R.mipmap.ic_launcher)
      add(
        Root.COLUMN_FLAGS,
        Root.FLAG_SUPPORTS_CREATE or Root.FLAG_LOCAL_ONLY or Root.FLAG_SUPPORTS_IS_CHILD,
      )
    }
    return cursor
  }

  override fun queryDocument(documentId: String, projection: Array<out String>?): Cursor {
    val cursor = MatrixCursor(projection ?: STANDARD_DOKUMENTSPALTEN)
    dokumente.gesperrt { zeileHinzufuegen(cursor, documentId, dokumente.vorhanden(documentId)) }
    return cursor
  }

  override fun queryChildDocuments(
    parentDocumentId: String,
    projection: Array<out String>?,
    sortOrder: String?,
  ): Cursor {
    val cursor = MatrixCursor(projection ?: STANDARD_DOKUMENTSPALTEN)
    dokumente.gesperrt {
      for (kind in dokumente.kinder(parentDocumentId)) {
        zeileHinzufuegen(cursor, dokumente.idFuer(kind), kind)
      }
    }
    cursor.setNotificationUri(
      context!!.contentResolver,
      DocumentsContract.buildChildDocumentsUri(authority, parentDocumentId),
    )
    return cursor
  }

  override fun isChildDocument(parentDocumentId: String, documentId: String): Boolean =
    try {
      dokumente.istNachfahre(parentDocumentId, documentId)
    } catch (e: UnzulaessigerZugriff) {
      false
    }

  override fun openDocument(
    documentId: String,
    mode: String,
    signal: CancellationSignal?,
  ): ParcelFileDescriptor {
    val modus = OeffnungsModus.aus(mode)
    // Prüfung und Öffnen unter derselben Sperre; O_NOFOLLOW zusätzlich gegen
    // einen Link als letztes Segment. Kein O_CREAT: nur vorhandene Dateien.
    return dokumente.gesperrt {
      val datei = dokumente.zumOeffnen(documentId)
      val deskriptor = try {
        Os.open(datei.path, posixFlags(modus) or OsConstants.O_NOFOLLOW, 0)
      } catch (e: ErrnoException) {
        throw UnzulaessigerZugriff("Öffnen fehlgeschlagen")
      }
      try {
        ParcelFileDescriptor.dup(deskriptor)
      } finally {
        Os.close(deskriptor)
      }
    }
  }

  override fun createDocument(
    parentDocumentId: String,
    mimeType: String,
    displayName: String,
  ): String {
    val ordner = mimeType == Document.MIME_TYPE_DIR
    val name = if (ordner) displayName else mitEndung(displayName, mimeType)
    val id = dokumente.gesperrt { dokumente.anlegen(parentDocumentId, name, ordner) }
    benachrichtige(parentDocumentId)
    return id
  }

  override fun renameDocument(documentId: String, displayName: String): String {
    val neueId = dokumente.gesperrt { dokumente.umbenennen(documentId, displayName) }
    if (neueId != documentId) revokeDocumentPermission(documentId)
    benachrichtige(elternId(documentId))
    return neueId
  }

  override fun moveDocument(
    sourceDocumentId: String,
    sourceParentDocumentId: String,
    targetParentDocumentId: String,
  ): String {
    val neueId = dokumente.gesperrt {
      dokumente.verschieben(sourceDocumentId, sourceParentDocumentId, targetParentDocumentId)
    }
    revokeDocumentPermission(sourceDocumentId)
    benachrichtige(sourceParentDocumentId)
    benachrichtige(targetParentDocumentId)
    return neueId
  }

  override fun deleteDocument(documentId: String) {
    dokumente.gesperrt { dokumente.loeschen(documentId) }
    revokeDocumentPermission(documentId)
    benachrichtige(elternId(documentId))
  }

  private fun zeileHinzufuegen(cursor: MatrixCursor, id: String, datei: File) {
    val wurzel = dokumente.istWurzel(id)
    val flags = when {
      datei.isDirectory && wurzel -> Document.FLAG_DIR_SUPPORTS_CREATE
      datei.isDirectory -> Document.FLAG_DIR_SUPPORTS_CREATE or AENDERBAR
      else -> Document.FLAG_SUPPORTS_WRITE or AENDERBAR
    }
    cursor.newRow().apply {
      add(Document.COLUMN_DOCUMENT_ID, id)
      add(
        Document.COLUMN_DISPLAY_NAME,
        if (wurzel) context!!.getString(R.string.datenordner_wurzel_titel) else datei.name,
      )
      add(Document.COLUMN_MIME_TYPE, if (datei.isDirectory) Document.MIME_TYPE_DIR else mimeTyp(datei))
      add(Document.COLUMN_FLAGS, flags)
      add(Document.COLUMN_SIZE, if (datei.isFile) datei.length() else null)
      add(Document.COLUMN_LAST_MODIFIED, datei.lastModified())
    }
  }

  private fun benachrichtige(elternId: String) {
    context!!.contentResolver.notifyChange(
      DocumentsContract.buildChildDocumentsUri(authority, elternId),
      null,
      false,
    )
  }

  private fun elternId(id: String): String = id.substringBeforeLast('/', WURZEL_ID)

  private fun mimeTyp(datei: File): String =
    MimeTypeMap.getSingleton().getMimeTypeFromExtension(datei.extension.lowercase())
      ?: "application/octet-stream"

  private fun mitEndung(name: String, mimeType: String): String {
    val endung = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: return name
    return if (name.lowercase().endsWith(".$endung")) name else "$name.$endung"
  }

  private companion object {
    const val AENDERBAR =
      Document.FLAG_SUPPORTS_DELETE or Document.FLAG_SUPPORTS_RENAME or Document.FLAG_SUPPORTS_MOVE

    val STANDARD_WURZELSPALTEN = arrayOf(
      Root.COLUMN_ROOT_ID, Root.COLUMN_DOCUMENT_ID, Root.COLUMN_TITLE,
      Root.COLUMN_ICON, Root.COLUMN_FLAGS,
    )

    val STANDARD_DOKUMENTSPALTEN = arrayOf(
      Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE,
      Document.COLUMN_FLAGS, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED,
    )

    fun posixFlags(modus: OeffnungsModus): Int {
      var flags = when {
        modus.lesen && modus.schreiben -> OsConstants.O_RDWR
        modus.schreiben -> OsConstants.O_WRONLY
        else -> OsConstants.O_RDONLY
      }
      if (modus.abschneiden) flags = flags or OsConstants.O_TRUNC
      if (modus.anhaengen) flags = flags or OsConstants.O_APPEND
      return flags
    }

    fun istSymbolischerLink(datei: File): Boolean =
      try {
        OsConstants.S_ISLNK(Os.lstat(datei.path).st_mode)
      } catch (e: ErrnoException) {
        false
      }
  }
}
