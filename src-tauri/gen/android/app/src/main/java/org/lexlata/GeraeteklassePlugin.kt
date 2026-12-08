package org.lexlata

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@TauriPlugin
class GeraeteklassePlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun lesen(invoke: Invoke) {
        val klasse = (activity as? MainActivity)?.geraeteklasse
        val antwort = JSObject()
        if (klasse != null) antwort.put("klasse", klasse.bezeichnung)
        invoke.resolve(antwort)
    }
}
