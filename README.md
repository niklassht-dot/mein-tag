# Mein Tag

Persönlicher Planer für Training, Termine und To-dos als installierbare Web-App (PWA).
Die Daten werden auf Netlify gespeichert und zwischen Handy und Rechner synchronisiert. Geschützt ist alles mit einem PIN (Standard: **2109**).

## Bereiche

Im Mittelpunkt stehen drei Dinge: **Training**, **Termine** und **To-dos**.

- **Heute (Startseite):**
  - Trainingskarte: was heute geplant ist (mit den letzten Gewichten pro Übung), ein laufendes Training oder das erledigte, dazu die Trainingswoche Mo–So
  - Termine des Tages als abhakbare Boxen mit roter Jetzt-Linie
  - To-dos von heute, überfällige und die ohne Datum, mit Schnelleingabe
  - Lead-Follow-ups klein und aufklappbar ganz unten (nur dein Zugang)
- **Kalender:** Termine, Arbeitszeiten und Gym, auch **wiederkehrend** (wöchentlich an bestimmten Tagen oder täglich, optional mit Enddatum). Einzelne Tage lassen sich auslassen. Dazu To-dos und Lead-Follow-ups.
- **To-dos:** optional mit Datum, wiederkehrend (täglich, wöchentlich, monatlich; Abhaken schiebt auf die nächste Fälligkeit), „Wiegen“ öffnet beim Abhaken die Gewichtseingabe, Tags mit eigenen Farben, eigene Push-Uhrzeiten
- **Training:**
  - Trainingspläne anlegen und Trainings als Logbuch dokumentieren
  - **Timer:** Gesamtzeit ab dem Start, nach jedem Satz ein Pausen-Timer, beides auch in der Dynamic Island
  - Kraftfortschritt pro Woche in % und (ab 01.01.2027) seit Jahresbeginn: Nullpunkt ist je Übung das erste Training des Jahres, Übungen über die Zeit vergleichen
  - **Sportjahr:** ein Kästchen pro Tag, zeigt Kraft, Ausdauer oder beides, mit Jahreswechsel
  - **Ausdauer:** Joggen und Fahrrad mit Dauer, Kilometern, Ø Puls und Herzfrequenz-Zone (Zone 1–5, auf Wunsch automatisch aus dem Maximalpuls)
  - **Laufplan:** 5 km bis Marathon mit Wunschzeit, Lauftagen und Zieltag. Die App berechnet Umfang, Tempo und Einheiten pro Woche (`run-plan.js`, ohne externe Dienste)
  - **Rangsystem** Bronze → Silber → Gold → Platin → Diamant → Champion mit Körperabbildung in Rangfarben. Verglichen werden die Übungen aus den eigenen Trainingsplänen; die Vergleichsübung lässt sich je Übung ändern (Werte angelehnt an strengthlevel.com)
- Unter „Mehr“: **Körper** (Gewicht, Fortschrittsfotos), **Ziele** (wachsen mit dem Körpergewicht oder einer Übung mit), **Tagebuch** und **Ideen**

Navigiert wird über die Tab-Leiste unten und die **Dynamic Island** oben (alle Bereiche, Push, Zugänge).

## Einmalig veröffentlichen (eigene Netlify-Seite)

```bash
cd ~/Downloads && unzip -o mein-tag.zip && cd mein-tag && npm install
npx netlify-cli sites:create
npx netlify-cli deploy --prod
```

Bei `sites:create` wählst du dein Team und einen Namen, zum Beispiel `mein-tag-niklas`. Die Seite ist danach unter `https://<name>.netlify.app` erreichbar.
Für spätere Updates reicht `npx netlify-cli deploy --prod`.

## Aufs Handy

- **iPhone:** Seite in Safari öffnen → **Teilen → Zum Home-Bildschirm**. Dann die App „Mein Tag“ öffnen und **🔔 Push aktivieren** → **Erlauben** tippen.
- **Android:** Seite in Chrome öffnen → Menü → **Zum Startbildschirm hinzufügen** → 🔔 tippen → **Erlauben**.

## Einstellungen (optional)

Unter Netlify → *Site configuration → Environment variables*. Nach einer Änderung einmal neu deployen.

| Variable | Wofür |
|---|---|
| `LIFE_PIN` | Eigener PIN statt 2109 |
| `LIFE_OWNER` | Dein Benutzername, Standard `niklas` |
| `LEADS_PIN` | Nur nötig, wenn du den PIN der Lead-Liste änderst |

## Weitere Zugänge

Im Menü (Insel oben) → **👥 Zugänge** legst du weitere Benutzer mit Namen und PIN an. Jeder Zugang hat eigene, getrennte Daten (Tagebuch, Training, To-dos, Push usw.). Die Lead-Follow-ups sieht nur dein Zugang.
Anmelden: Benutzername + PIN eingeben. Mit „Benutzernamen in diesem Browser merken“ muss der Name nur einmal eingegeben werden. Dein eigener Zugang funktioniert auch mit leerem Benutzernamen.

## Benachrichtigungen

- **30 Minuten vorher:** Termine und geplante Trainings mit Uhrzeit (pro Termin abschaltbar)
- **To-dos:** Sammel-Erinnerung (Standard 8:00, unter To-dos → Glocke: Uhrzeit, Wochenende und An/Aus einstellbar) mit den heutigen To-dos und allen ohne Datum. Für einzelne To-dos lässt sich eine eigene Uhrzeit wählen (ohne Datum: täglich) oder die Erinnerung ausschalten.

Lead-Follow-ups meldet weiterhin die Lead-Liste selbst.
