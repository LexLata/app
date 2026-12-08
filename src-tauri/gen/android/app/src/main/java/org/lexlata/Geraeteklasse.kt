package org.lexlata

import android.app.Activity
import android.os.Build
import android.util.DisplayMetrics

internal enum class Geraeteklasse(val bezeichnung: String) {
    HANDY("handy"),
    TABLET("tablet"),
}

internal fun klassifiziereDisplay(breitePixel: Int, hoehePixel: Int, dichte: Float): Geraeteklasse? {
    if (breitePixel <= 0 || hoehePixel <= 0 || !dichte.isFinite() || dichte <= 0f) return null
    return if (minOf(breitePixel, hoehePixel) / dichte >= 600f) {
        Geraeteklasse.TABLET
    } else {
        Geraeteklasse.HANDY
    }
}

@Suppress("DEPRECATION")
internal fun liesGeraeteklasse(activity: Activity): Geraeteklasse? {
    val fensterverwaltung = activity.windowManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val maximum = fensterverwaltung.maximumWindowMetrics
        val dichte = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            maximum.density
        } else {
            // WindowMetrics liefert die zugehörige Dichte erst ab API 34.
            val displayMasse = DisplayMetrics()
            fensterverwaltung.defaultDisplay.getRealMetrics(displayMasse)
            displayMasse.density
        }
        return klassifiziereDisplay(maximum.bounds.width(), maximum.bounds.height(), dichte)
    }
    // getRealMetrics erfasst auch im Android-Mehrfensterbetrieb das Display.
    val displayMasse = DisplayMetrics()
    fensterverwaltung.defaultDisplay.getRealMetrics(displayMasse)
    return klassifiziereDisplay(displayMasse.widthPixels, displayMasse.heightPixels, displayMasse.density)
}
