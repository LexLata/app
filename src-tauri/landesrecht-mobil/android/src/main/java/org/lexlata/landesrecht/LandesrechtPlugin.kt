// Natives Android-Plugin für den Landesrecht-Import: je Abruf eine eigenständige,
// nicht eingehängte WebView in einem eigenen Browserprofil, ohne App-IPC.
// Navigation ist auf Portal-HTTPS begrenzt; Frist, Ladefehler, Renderer-Ende und
// Hintergrundwechsel beenden den Abruf. Ohne Unterstützung getrennter Profile
// scheitert der Abruf mit Meldung (nie Standardprofil).
// Profile: fester Pool lexlata-landesrecht-1..PROFILANZAHL (= Grenze paralleler
// Abrufe in mobil.rs, Kopplungstest scripts/pruefungen/plattform/
// landesrecht-profilpool.test.ts). Android gibt ein Profil nach destroy() bis zum
// Prozessende nicht frei; daher wiederverwenden statt löschen. Ein Abruf belegt
// ein freies Profil exklusiv; vor dem Laden werden Cookies, HTTP-Cache und
// Webdaten des Profils gelöscht. Beim ersten Öffnen nach Prozessstart werden alle
// eigenen Profile (auch alte lexlata-landesrecht-<uuid>) gelöscht; Fehler dabei
// werden nur protokolliert.
// Gesteuert aus src-tauri/src/landesrecht_import/mobil.rs (oeffnen, auswerten,
// schliessen).
package org.lexlata.landesrecht

import android.app.Activity
import android.net.Uri
import android.net.http.SslError
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import java.io.ByteArrayInputStream
import org.json.JSONTokener

private const val PROFILPRAEFIX = "lexlata-landesrecht-"
private const val PROTOKOLL = "LandesrechtPlugin"

// Muss MAX_PARALLELE_ABRUFE in src-tauri/src/landesrecht_import/mobil.rs entsprechen.
private const val PROFILANZAHL = 4

private fun istPortaladresse(url: Uri?): Boolean =
  url?.scheme == "https" && url.host == "www.landesrecht-bw.de" &&
    (url.port == -1 || url.port == 443) && url.userInfo == null

@TauriPlugin
class LandesrechtPlugin(activity: Activity) : app.tauri.plugin.Plugin(activity) {
  private val kontext = activity.applicationContext
  private val ui = Handler(Looper.getMainLooper())
  private val abrufe = mutableMapOf<String, Abruf>()
  private val fehler = mutableMapOf<String, String>()
  /** Alte eigene Profile werden einmal je Prozess beim ersten Öffnen gelöscht. */
  private var aufgeraeumt = false

  private class Abruf(val browser: WebView, val profil: String, val frist: Runnable) {
    var auswertung: Invoke? = null
  }

  private fun profilUnterstuetzt() = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

  @Command
  fun oeffnen(invoke: Invoke) {
    val argumente = invoke.getArgs()
    val kennung = argumente.getString("kennung")
    val url = Uri.parse(argumente.getString("url"))
    ui.post {
      if (!istPortaladresse(url) ||
        !ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
      ) {
        invoke.reject("Der Landesrecht-Abruf kann nicht gestartet werden.")
        return@post
      }
      try {
        if (!profilUnterstuetzt()) {
          invoke.reject(
            "Landesrecht kann auf diesem Gerät nicht importiert werden: Die installierte " +
              "Android System WebView unterstützt keine getrennten Browserprofile. " +
              "Bitte Android System WebView über Google Play aktualisieren."
          )
          return@post
        }
        raeumeAlteProfileAuf()
        val profil = freiesProfil()
        if (profil == null) {
          invoke.reject("Es laufen bereits $PROFILANZAHL Abrufe für Landesrecht.")
          return@post
        }
        val browser = WebView(kontext)
        val frist = Runnable {
          beende(kennung, "Zeitüberschreitung beim Abruf des Landesrecht-Portals.")
        }
        val abruf = Abruf(browser, profil, frist)
        abrufe[kennung] = abruf
        WebViewCompat.setProfile(browser, profil)
        richteBrowserEin(browser, kennung)
        ui.postDelayed(frist, 45_000)
        leereProfil(browser, profil) {
          // Abruf kann während des Löschens beendet worden sein.
          if (abrufe[kennung] === abruf) browser.loadUrl(url.toString())
        }
        invoke.resolve()
      } catch (e: RuntimeException) {
        beende(kennung)
        invoke.reject("Die Browseransicht für Landesrecht konnte nicht gestartet werden.", e)
      }
    }
  }

  private fun freiesProfil(): String? {
    val belegt = abrufe.values.map { it.profil }.toSet()
    return (1..PROFILANZAHL).map { PROFILPRAEFIX + it }.firstOrNull { it !in belegt }
  }

  /** Löscht einmal je Prozess alle eigenen Profile ohne laufenden Abruf.
   *  Bricht das Öffnen nie ab. */
  private fun raeumeAlteProfileAuf() {
    if (aufgeraeumt) return
    aufgeraeumt = true
    val belegt = abrufe.values.map { it.profil }.toSet()
    try {
      val store = ProfileStore.getInstance()
      store.getAllProfileNames()
        .filter { it.startsWith(PROFILPRAEFIX) && it !in belegt }
        .forEach { profil ->
          try {
            store.deleteProfile(profil)
          } catch (e: RuntimeException) {
            Log.w(PROTOKOLL, "Browserprofil $profil konnte nicht gelöscht werden: $e")
          }
        }
    } catch (e: RuntimeException) {
      Log.w(PROTOKOLL, "Browserprofile für Landesrecht konnten nicht aufgeräumt werden.", e)
    }
  }

  /** Löscht Cookies, HTTP-Cache und Webdaten des Profils; danach [fertig].
   *  Webdaten und Cache werden synchron angestoßen, Cookies mit Rückmeldung. */
  private fun leereProfil(browser: WebView, profil: String, fertig: () -> Unit) {
    val daten = ProfileStore.getInstance().getOrCreateProfile(profil)
    browser.clearCache(true)
    daten.webStorage.deleteAllData()
    daten.geolocationPermissions.clearAll()
    daten.cookieManager.removeAllCookies { ui.post(fertig) }
  }

  @Suppress("SetJavaScriptEnabled")
  private fun richteBrowserEin(browser: WebView, kennung: String) {
    // Diese WebView bleibt außerhalb der Ansichtshierarchie und hat keine JavaScript-Schnittstelle.
    browser.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      useWideViewPort = true
      setGeolocationEnabled(false)
      mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
      setSupportMultipleWindows(true)
    }
    browser.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(request: PermissionRequest) = request.deny()

      override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
        result.confirm()
        return true
      }

      override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
        result.cancel()
        return true
      }

      override fun onJsPrompt(
        view: WebView, url: String, message: String, defaultValue: String, result: JsPromptResult
      ): Boolean {
        result.cancel()
        return true
      }

      override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult): Boolean {
        result.confirm()
        return true
      }
    }
    browser.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (istPortaladresse(request.url)) return false
        if (request.isForMainFrame) {
          meldeFremdeNavigation(kennung)
        }
        return true
      }

      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        if (!request.isForMainFrame || istPortaladresse(request.url)) return null
        // shouldOverrideUrlLoading erfasst keine Formularnavigation per POST.
        meldeFremdeNavigation(kennung)
        return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(byteArrayOf()))
      }

      override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
        if (!istPortaladresse(Uri.parse(url))) {
          meldeFremdeNavigation(kennung)
        }
      }

      override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) {
          ui.post { beende(kennung, "Das Landesrecht-Portal konnte nicht geladen werden: ${error.description}") }
        }
      }

      override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame) {
          ui.post { beende(kennung, "Das Landesrecht-Portal konnte nicht geladen werden (HTTP ${response.statusCode}).") }
        }
      }

      override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        handler.cancel()
      }

      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        beende(kennung, "Die Browseransicht für Landesrecht wurde beendet.", rendererBeendet = true)
        return true
      }
    }
    // Ein eigener Viewport ist auch ohne eingehängte Ansicht für das Portal-Layout nötig.
    // Wie unter iOS: 1000×800, Standard-User-Agent, nicht in die Activity eingehängt.
    val dichte = kontext.resources.displayMetrics.density
    val breite = (1000 * dichte).toInt()
    val hoehe = (800 * dichte).toInt()
    browser.measure(
      View.MeasureSpec.makeMeasureSpec(breite, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(hoehe, View.MeasureSpec.EXACTLY),
    )
    browser.layout(0, 0, breite, hoehe)
  }

  private fun meldeFremdeNavigation(kennung: String) {
    ui.post { beende(kennung, "Das Landesrecht-Portal hat zu einer unzulässigen Adresse weitergeleitet.") }
  }

  @Command
  fun auswerten(invoke: Invoke) {
    val argumente = invoke.getArgs()
    val kennung = argumente.getString("kennung")
    val skript = argumente.getString("skript")
    ui.post {
      val abruf = abrufe[kennung]
      if (abruf == null) {
        invoke.reject(fehler[kennung] ?: "Der Landesrecht-Abruf ist beendet.")
        return@post
      }
      if (!istPortaladresse(abruf.browser.url?.let(Uri::parse))) {
        invoke.resolve(JSObject().put("wert", ""))
        return@post
      }
      abruf.auswertung = invoke
      abruf.browser.evaluateJavascript(skript) { json ->
        if (abruf.auswertung !== invoke) return@evaluateJavascript
        abruf.auswertung = null
        val wert = if (json == null) "" else (JSONTokener(json).nextValue() as? String).orEmpty()
        invoke.resolve(JSObject().put("wert", wert))
      }
    }
  }

  @Command
  fun schliessen(invoke: Invoke) {
    val kennung = invoke.getArgs().getString("kennung")
    ui.post {
      beende(kennung)
      fehler.remove(kennung)
      invoke.resolve()
    }
  }

  override fun onStop(activity: AppCompatActivity) = beendeBeiHintergrund()

  override fun onDestroy(activity: AppCompatActivity) = beendeBeiHintergrund()

  private fun beendeBeiHintergrund() {
    abrufe.keys.toList().forEach {
      beende(it, "Der Landesrecht-Abruf wurde beim Wechsel in den Hintergrund beendet.")
    }
  }

  private fun beende(kennung: String, fehlertext: String? = null, rendererBeendet: Boolean = false) {
    val abruf = abrufe.remove(kennung) ?: return
    if (fehlertext != null) {
      fehler[kennung] = fehlertext
      Log.w(PROTOKOLL, "Landesrecht-Abruf beendet: $fehlertext")
    }
    ui.removeCallbacks(abruf.frist)
    abruf.auswertung?.reject(fehlertext ?: "Der Landesrecht-Abruf ist beendet.")
    abruf.auswertung = null
    try {
      if (!rendererBeendet) abruf.browser.stopLoading()
      abruf.browser.destroy()
    } catch (e: RuntimeException) {
      Log.w(PROTOKOLL, "Browseransicht für Landesrecht nicht sauber beendet.", e)
    }
  }
}
