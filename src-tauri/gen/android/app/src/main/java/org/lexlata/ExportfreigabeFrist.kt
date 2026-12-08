package org.lexlata

import java.io.File

private const val FREIGABEFRIST_MS = 24 * 60 * 60 * 1000L

/** Entfernt abgelaufene Kopien und liefert den nächsten Ablaufzeitpunkt. */
internal fun bereinigeExportfreigaben(
    basis: File,
    jetzt: Long,
    entfernen: (File) -> Unit,
): Long? {
    var naechsterAblauf: Long? = null
    for (ordner in basis.listFiles().orEmpty()) {
        val uebergabe = ordner.lastModified()
        val ablauf = uebergabe + FREIGABEFRIST_MS
        if (uebergabe == 0L || ablauf <= jetzt) {
            entfernen(ordner)
        } else {
            naechsterAblauf = minOf(naechsterAblauf ?: ablauf, ablauf)
        }
    }
    return naechsterAblauf
}
