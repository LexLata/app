# Glossar: Veröffentlichung

- Codesignatur = kryptografischer Nachweis der Herkunft unter einer Signierungsidentität und der Unversehrtheit von Programmcode bzw. eines signierten Pakets. Abgrenzung: Updatesignatur
- Code Requirement = von macOS auswertbare Anforderung an die Code-Identität, z. B. Apple-Vertrauenskette, Zertifikatstyp, Entwicklerteam und Bundle-ID; ermöglicht die verbindliche Prüfung der erwarteten Signierungsidentität.
- Signierungsidentität = Zertifikat und zugehöriger privater Schlüssel
- Developer-ID-Zertifikat = von Apple ausgestelltes Zertifikat zur Codesignierung von macOS-Software für den Vertrieb außerhalb des Mac App Store
- Hardened Runtime = macOS-Schutzmechanismus, der bestimmte Eingriffe in die Ausführung signierten Programmcodes beschränkt
- Notarisierung = automatisierte Sicherheitsprüfung signierter Software durch Apple vor der Veröffentlichung; keine Garantie für Schadsoftwarefreiheit
- Notarisierungsticket = von Apple ausgestellter Nachweis einer erfolgreichen Notarisierung
- Stapling = Anheften des Notarisierungstickets an die App bzw. das Veröffentlichungspaket
- Gatekeeper = macOS-Sicherheitsmechanismus zur Prüfung der Herkunft, Unversehrtheit und Zulässigkeit von Software, insbesondere aus dem Internet
- Notarisierungsprofil = benannter Schlüsselbundeintrag mit Zugangsdaten zum Apple-Notarisierungsdienst
- Updatesignatur = kryptografischer Nachweis der Herkunft und Unversehrtheit eines Updatepakets unter dem in LexLata hinterlegten öffentlichen Updateschlüssel; wird vor der Installation geprüft. Abgrenzung: Codesignatur
- Code-Identität = von Apple über Prüfwerte (CDHash) erfasste Identität der signierten Codebestandteile einer App. Abgrenzung: Signierungsidentität
- Prüfbau = macOS-Bau aus dem geprüften öffentlichen Tag zur Abnahme, ohne Veröffentlichung, Updatesignatur oder Updatemanifest mit vollständiger Apple-Prüfkette
- Testschlüssel = vom produktiven Updateschlüssel verschiedener Schlüssel ausschließlich für den lokalen Endpunkt-Test
- Prüfbau = macOS-Bau aus dem geprüften öffentlichen Tag mit vollständiger Apple-Prüfkette zur Abnahme, ohne Veröffentlichung, Updatesignatur oder Updatemanifest (unter macOS `.app.tar.gz`)
