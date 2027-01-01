# RurNova: Feedback einrichten

Der Button funktioniert im Hauptmenü, auf der Karte und am Spielende. Bis die vier öffentlichen Schlüssel eingetragen sind, ist nur Kopieren möglich. Im Betrieb wird Firebase erst beim Senden geladen. Eine Bestätigung mit RN-Nummer bedeutet: Firestore hat die Meldung gespeichert. Sie ist keine Lesebestätigung von Telegram.

## 1. Firebase Spark vorbereiten

1. Öffne die [Firebase-Konsole](https://console.firebase.google.com/) mit dem Google-Konto, das später das Skript ausführt. Verwende ein eigenes Projekt für das Feedback, Tarif **Spark**. Analytics ist unnötig. Es sind weder Cloud Functions noch ein öffentlich erreichbares Skript erforderlich.
2. Unter **Projektübersicht → App hinzufügen → Web** die App „RurNova“ registrieren. Hosting muss nicht umgestellt werden. Unter **Projekteinstellungen → Allgemein** findest du die Projekt-ID (Text), die Projektnummer (Zahl) und bei der Web-App die SDK-Konfiguration. Notiere apiKey, appId und projectId.
3. **Authentication → Anmeldemethode → Anonym** aktivieren. Kein Spieler braucht ein Passwort. Firebase erzeugt beim ersten Versand eine Kennung. [Anonyme Anmeldung](https://firebase.google.com/docs/auth/web/anonymous-auth)
4. **Firestore Database → Datenbank erstellen**: Standard Edition, Native Mode, ID `(default)`, z. B. Frankfurt (europe-west3), Produktionsmodus. In **Regeln** den Inhalt von [firestore.rules](../../firestore.rules) einfügen und veröffentlichen. Die Sammlungen entstehen beim ersten Versand. Bei einer vorhandenen Datenbank keine anderen Regeln überschreiben; überlappende allgemeine Freigaben können diese Beschränkungen unwirksam machen.
5. Unter [Google Cloud reCAPTCHA](https://console.cloud.google.com/security/recaptcha) dasselbe Projekt auswählen. Einen **Web-Schlüssel, scorebasiert** für deine produktiven Spiel-Domains erstellen (Hostnamen ohne https und Pfad, keine Checkbox-Challenge). Bei Firebase **App Check → Apps → RurNova → Registrieren → reCAPTCHA Enterprise** den öffentlichen Websiteschlüssel eintragen. [Firebase-Anleitung](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
6. **App Check → APIs → Cloud Firestore**: nach einem verifizierten Testzugriff die Erzwingung aktivieren und noch einmal testen. Bei einem neuen, ausschließlich für Feedback genutzten Projekt kannst du sie gleich aktivieren. Vor Freigabe prüfen, dass unbestätigte Zugriffe abgelehnt werden. Nicht nur das SDK einbinden.

Die Regeln erlauben ausschließlich neue Meldungen, keine Lesezugriffe der Spieler. Ein atomarer zweiter Schreibvorgang in feedbackLimits begrenzt auf eine Meldung je anonymer Kennung pro Minute. Keine globale Sperre: neue Kennungen sind möglich. App Check, Nutzung und [Firestore-Kontingente](https://firebase.google.com/docs/firestore/quotas) kontrollieren. Ohne Abrechnung stehen [10.000 reCAPTCHA-Prüfungen pro Monat und Organisation](https://cloud.google.com/recaptcha/docs/billing-information) zur Verfügung. Beim Überschreiten können Anfragen abgewiesen werden.

## 2. Spiel konfigurieren

Die folgenden Werte in der Datei `.env.local` neben package.json ergänzen. Bestehende Einstellungen beibehalten. Die Namen links sind exakt vorgegeben, rechts stehen hier Platzhalter:

```dotenv
VITE_FEEDBACK_API_KEY=apiKey_der_Web_App
VITE_FEEDBACK_APP_ID=appId_der_Web_App
VITE_FEEDBACK_PROJECT_ID=projectId_des_Projekts
VITE_FEEDBACK_SITE_KEY=oeffentlicher_reCAPTCHA_Websiteschluessel
VITE_GAME_VERSION=2.1
```

Die Version ist optional. Alle VITE-Werte sind öffentlich im Browser sichtbar. **Keine Bot-Tokens, privaten Schlüssel, Empfängeradressen oder Passwörter hier eintragen.** Nach Änderungen Vite neu starten. Für eine Veröffentlichung die Variablen auch beim Build des Hosters setzen, `npm ci`, dann `npm run build` ausführen und wie bisher dist bereitstellen. Ein Git-Push allein richtet diese Werte nicht ein.

**Lokaler Test:** Verwende einen eigenen Testbrowser. Vor dem ersten Senden auf localhost bzw. 127.0.0.1 in dessen Entwicklerkonsole `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` setzen. Das Formular absenden und den in der Konsole angezeigten Debug-Token unter Firebase → App Check → Apps → ⋮ → Debug-Tokens verwalten eintragen. Bei Bedarf neu laden, die Zeile vor dem Senden erneut ausführen und testen. Den Token geheim halten und nach dem Test widerrufen. Kein localhost in die reCAPTCHA-Domains eintragen. [Debug-Anleitung](https://firebase.google.com/docs/app-check/web/debug-provider)

## 3. Telegram und Gmail verbinden

1. [@BotFather](https://t.me/BotFather) in Telegram öffnen. Mit `/newbot` einen eigenen Bot anlegen, Namen und Benutzernamen vergeben. Den Token wie ein Passwort schützen. Öffne den neuen Bot selbst und sende ihm privat `/start`. Der Bot benötigt keine Gruppenrechte.
2. Unter [Google Apps Script](https://script.google.com/) mit dem Firebase-Konto ein neues **privates** Projekt anlegen. Den Inhalt von [Code.gs](Code.gs) in die gleichnamige Datei einsetzen. Nicht als Web-App veröffentlichen. Wer das Skript bearbeiten kann, kann die Zugangsdaten lesen.
3. In den Projekteinstellungen das Anzeigen der Manifestdatei aktivieren. Im Editor den Inhalt von appsscript.json durch [dieses Manifest](appsscript.json) ersetzen und speichern. Die Berechtigungen erlauben Firestore, ausgehende HTTP-Aufrufe, Mailversand und den Zeittrigger.
4. In der [Google Cloud Console](https://console.cloud.google.com/) das Firebase-Projekt auswählen. Bei **Google Auth Platform** bei Bedarf Branding, Supportadresse und Zielgruppe einrichten. Für ein privates Gmail-Konto extern wählen und im Testmodus dich selbst als Testnutzer hinzufügen. In den Apps-Script-Projekteinstellungen unter **Google Cloud Platform-Projekt → Projekt ändern** die numerische Projektnummer zuordnen. In Cloud **APIs & Dienste** prüfen, dass die Cloud Firestore API aktiv ist. Das ausführende Konto benötigt Datenzugriff, z. B. die Rolle Cloud Datastore User. [Cloud-Projekt verbinden](https://developers.google.com/apps-script/guides/cloud-platform-projects)
5. Unter **Projekteinstellungen → Skripteigenschaften** drei Eigenschaften anlegen: `FIREBASE_PROJECT_ID` = Projekt-ID als Text, `TELEGRAM_TOKEN` = Token von BotFather, `FALLBACK_EMAIL` = deine Gmail-Empfängeradresse. Kein Gmail-Passwort nötig.
6. Im Editor oben die Funktion **findChat** auswählen und ausführen. Googles Berechtigungsabfrage für dein eigenes geprüftes Skript bestätigen. Im Ausführungsprotokoll deinen Namen und die zugehörige Zahl prüfen. Nur die Zahl als vierte Skripteigenschaft `TELEGRAM_CHAT_ID` eintragen. Anzeige leer? Dem Bot erneut privat /start schicken. Bei mehreren Kontakten niemals eine fremde ID übernehmen.
7. **testTelegram**, **testGmail** und **testFirestore** einzeln ausführen. Telegram und Postfach prüfen. testFirestore darf „Offen im Testabruf: 0“ melden. Bei 403: Projektzuordnung, Firestore API, IAM und Autorisierung des richtigen Google-Kontos prüfen. Die Firestore-Regeln für Spieler nicht öffnen.
8. **install** einmal ausführen. In **Trigger** muss genau ein zeitbasierter Aufruf von processFeedback pro Minute stehen. Einen bestehenden Trigger legt install nicht doppelt an. [Zeittrigger](https://developers.google.com/apps-script/guides/triggers/installable) laufen unter dem Konto, das sie erstellt.
9. Für Dauerbetrieb beachten: Bei externer OAuth-App im Testmodus kann Google die Autorisierung nach [sieben Tagen](https://developers.google.com/identity/protocols/oauth2#expiration) verfallen lassen. Die OAuth-Zielgruppe für den dauerhaften Betrieb passend konfigurieren und ggf. erneut autorisieren. Das Skript selbst bleibt privat.

## 4. Endkontrolle und Betrieb

- Im Hauptmenü oder auf der Karte **Feedback geben** öffnen und eine kurze Testmeldung absenden. Bei aktivierten Spielinformationen wird nur die sichtbare Zusammenfassung mitgeschickt, keine Karte und kein Spielstand. Die Version ist immer enthalten. Kontaktadresse und Nachricht werden auch an den Benachrichtigungskanal übermittelt. Vor Veröffentlichung Datenschutzhinweise, Empfängerkreis und Löschfristen festlegen.
- In **Firestore → Daten → feedback** nachsehen: Eintrag zunächst pending, nach erfolgreichem Versand sent mit channel telegram oder gmail und Zeitstempel sentAt. Die ersten acht Zeichen der Dokument-ID entsprechen der RN-Nummer. Der Versand läuft im Minutentakt, nicht garantiert in Echtzeit. **processFeedback** kann manuell gestartet werden.
- Optionaler Ausfalltest nur vor Freigabe mit Testdaten: TELEGRAM_TOKEN vorübergehend entfernen, eine weitere Meldung nach mindestens 60 Sekunden senden, Gmail und channel gmail prüfen, Token sofort wieder eintragen und testTelegram ausführen. Keine fremde Chat-ID verwenden.
- Das Skript lädt bis zu fünf offene Meldungen je Lauf. Gmail springt ein, wenn Telegram keine Bestätigung gibt. Bei doppeltem Ausfall bleibt die Meldung offen; nächster Versuch nach fünf Minuten. Bei unklarer Netzantwort sind doppelte Benachrichtigungen möglich, deshalb RN-Nummer vergleichen. Bei dauerhaftem Fehler die Ausführungen prüfen und die drei Einzeltests wiederholen. [Apps-Script-Kontingente](https://developers.google.com/apps-script/guides/services/quotas)
- Firestore speichert die Meldungen bis zur Löschung. Alte Meldungen, unbenötigte anonyme Konten und alte feedbackLimits regelmäßig prüfen und löschen. Für einen Stopp den Trigger entfernen und Schreibzugriffe sperren. Bei Tokenverlust über BotFather widerrufen und nur im Skript ersetzen.

## Lokale Tests ohne Konten

Mit laufendem Vite auf Port 3000: `npm test -- tests/feedback.spec.ts` prüft UI und simulierte Zustellungen. `node tools/feedback/test-rules.mjs <Pfad-zur-Firestore-Emulator.jar> [Java-Pfad]` prüft die Regeln gegen eine temporäre lokale Datenbank auf Port 18963. Keine Produktionsdaten nötig.
