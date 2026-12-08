// Natives iOS-Plugin für den Landesrecht-Import: je Abruf eine eigenständige,
// nicht eingehängte WKWebView mit flüchtigem Datenspeicher, ohne App-IPC.
// Navigation ist auf Portal-HTTPS begrenzt; Frist, Ladefehler, Prozessende
// und Hintergrundwechsel beenden den Abruf. Gesteuert aus
// src-tauri/src/landesrecht_import/mobil.rs (oeffnen, auswerten, schliessen).
import Tauri
import UIKit
import WebKit

private struct AbrufArgumente: Decodable {
  let kennung: String
  let url: URL
}

private struct AuswertungsArgumente: Decodable {
  let kennung: String
  let skript: String
}

private struct AbschlussArgumente: Decodable {
  let kennung: String
}

private func istPortaladresse(_ url: URL?) -> Bool {
  guard let url else { return false }
  return url.scheme == "https" && url.host == "www.landesrecht-bw.de"
    && (url.port ?? 443) == 443 && url.user == nil && url.password == nil
}

@MainActor
private final class LandesrechtAbruf: NSObject, WKNavigationDelegate {
  let browser: WKWebView
  var auswertung: Invoke?
  var frist: DispatchWorkItem?
  var abbruch: ((String) -> Void)?

  init(groesse: CGSize) {
    let konfiguration = WKWebViewConfiguration()
    konfiguration.websiteDataStore = .nonPersistent()
    konfiguration.preferences.javaScriptCanOpenWindowsAutomatically = false
    // Eine eigenständige WKWebView ohne ScriptMessageHandler und ohne App-Ansicht.
    browser = WKWebView(frame: CGRect(origin: .zero, size: groesse), configuration: konfiguration)
    super.init()
    browser.navigationDelegate = self
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    // Neue Fenster und fremde Navigationen sind auch für Unterrahmen gesperrt.
    let erlaubt = action.targetFrame != nil && istPortaladresse(action.request.url)
    decisionHandler(erlaubt ? .allow : .cancel)
    if !erlaubt && action.targetFrame?.isMainFrame == true {
      abbruch?("Das Landesrecht-Portal hat zu einer unzulässigen Adresse weitergeleitet.")
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
    decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
  ) {
    let status = (response.response as? HTTPURLResponse)?.statusCode ?? 0
    let erlaubt = istPortaladresse(response.response.url) && response.canShowMIMEType && status < 400
    decisionHandler(erlaubt ? .allow : .cancel)
    if !erlaubt && response.isForMainFrame {
      abbruch?("Das Landesrecht-Portal konnte nicht geladen werden (HTTP \(status)).")
    }
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    meldeLadefehler(error)
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error
  ) {
    meldeLadefehler(error)
  }

  private func meldeLadefehler(_ error: Error) {
    let fehler = error as NSError
    // Ein erlaubter Seitenwechsel kann den vorherigen Ladevorgang verdrängen.
    if fehler.domain == NSURLErrorDomain && fehler.code == NSURLErrorCancelled { return }
    abbruch?("Das Landesrecht-Portal konnte nicht geladen werden: \(error.localizedDescription)")
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    abbruch?("Die Browseransicht für Landesrecht wurde beendet.")
  }
}

private final class LandesrechtPlugin: Plugin {
  private var abrufe: [String: LandesrechtAbruf] = [:]
  private var fehler: [String: String] = [:]

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self, selector: #selector(hintergrund), name: UIApplication.didEnterBackgroundNotification, object: nil
    )
  }

  @MainActor
  @objc private func hintergrund() {
    for kennung in Array(abrufe.keys) {
      beende(kennung, fehlertext: "Der Landesrecht-Abruf wurde beim Wechsel in den Hintergrund beendet.")
    }
  }

  @objc func oeffnen(_ invoke: Invoke) throws {
    let argumente = try invoke.parseArgs(AbrufArgumente.self)
    DispatchQueue.main.async {
      guard UIApplication.shared.applicationState != .background, istPortaladresse(argumente.url) else {
        invoke.reject("Der Landesrecht-Abruf kann nicht gestartet werden.")
        return
      }
      let abruf = LandesrechtAbruf(groesse: CGSize(width: 1000, height: 800))
      let kennung = argumente.kennung
      abruf.abbruch = { [weak self] text in self?.beende(kennung, fehlertext: text) }
      let frist = DispatchWorkItem { [weak self] in
        self?.beende(kennung, fehlertext: "Zeitüberschreitung beim Abruf des Landesrecht-Portals.")
      }
      abruf.frist = frist
      self.abrufe[kennung] = abruf
      DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: frist)
      abruf.browser.load(URLRequest(url: argumente.url))
      invoke.resolve()
    }
  }

  @objc func auswerten(_ invoke: Invoke) throws {
    let argumente = try invoke.parseArgs(AuswertungsArgumente.self)
    DispatchQueue.main.async {
      guard let abruf = self.abrufe[argumente.kennung] else {
        invoke.reject(self.fehler[argumente.kennung] ?? "Der Landesrecht-Abruf ist beendet.")
        return
      }
      guard istPortaladresse(abruf.browser.url) else {
        invoke.resolve(["wert": ""])
        return
      }
      abruf.auswertung = invoke
      abruf.browser.evaluateJavaScript(argumente.skript) { [weak abruf] wert, fehler in
        guard let abruf, abruf.auswertung === invoke else { return }
        abruf.auswertung = nil
        // Beim Seitenwechsel kann der alte JavaScript-Kontext entfallen.
        // Die nächste Abfrage prüft erneut die Portaladresse und das erwartete DOM.
        invoke.resolve(["wert": fehler == nil ? (wert as? String ?? "") : ""])
      }
    }
  }

  @objc func schliessen(_ invoke: Invoke) throws {
    let argumente = try invoke.parseArgs(AbschlussArgumente.self)
    DispatchQueue.main.async {
      self.beende(argumente.kennung)
      self.fehler.removeValue(forKey: argumente.kennung)
      invoke.resolve()
    }
  }

  @MainActor
  private func beende(_ kennung: String, fehlertext: String? = nil) {
    guard let abruf = abrufe.removeValue(forKey: kennung) else { return }
    if let fehlertext { fehler[kennung] = fehlertext }
    abruf.frist?.cancel()
    abruf.abbruch = nil
    abruf.browser.navigationDelegate = nil
    abruf.browser.stopLoading()
    abruf.auswertung?.reject(fehlertext ?? "Der Landesrecht-Abruf ist beendet.")
    abruf.auswertung = nil
  }
}

@_cdecl("init_plugin_lexlata_landesrecht")
public func initPlugin() -> Plugin {
  LandesrechtPlugin()
}
