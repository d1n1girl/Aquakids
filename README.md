# Aquakids

Planungs-App für Schwimmunterricht: Kunden melden sich an und buchen freie Slots, sehen ihre Termine und können absagen.

## Stand

- `supabase/schema.sql`: Tabellen, Row Level Security, Buchen und Absagen als Datenbankfunktionen. **Ungetestet**, muss im Supabase-SQL-Editor laufen.
- `config.js`: Platzhalter für Supabase-URL und anon key. **Noch eintragen.**
- `index.html`, `app.js`: Anmeldung per E-Mail-Link, freie Termine buchen, eigene Termine absagen (normal oder krank).
- `js/rules.js` plus `js/rules.test.mjs`: Referenzregeln, Tests grün. Die SQL-Funktion `cancel_booking` setzt dieselben Regeln um.

## Einrichtung

1. Supabase-Projekt anlegen, SQL aus `supabase/schema.sql` im SQL-Editor ausführen.
2. Authentication > URL Configuration: Site URL und Redirect auf deine Webseite setzen.
3. `config.js` mit URL und anon key füllen.
4. Freie Slots anlegen: Table Editor, Tabelle `slots`, `starts_at` und `ends_at` eintragen.
5. Kunden anlegen: Tabelle `cards` mit `customer_id` (aus Authentication), `starts_on`.
6. Webseite veröffentlichen, z. B. GitHub Pages (Repo muss dafür öffentlich sein oder einen Paid-Plan haben).

## Noch offen

- Verschieben der restlichen Stunden nach einer Absage (heute nur gebucht/abgesagt, nicht verschoben).
- Benachrichtigungen: Kunde bei Änderung, Nadine bei Absage.
- Rechnungen: Upload durch dich, Ansicht für Kunden, Erinnerung an den Upload.
- Öffnungszeiten und Google Maps.
- Admin-Oberfläche (heute über Supabase Table Editor).
- Regel entschieden: 2 Absagen pro Karte, regulär oder krank. Die 12 Wochen mit 10 Stunden plus 2 Absagen passen.
- Null Puffer: Die 2 Absagen verbrauchen die 2 freien Wochen komplett.

## Annahmen

- Absage nur mindestens 24 Stunden vorher, auch bei Krankheit.
- Eine Stunde pro Woche, 10 Stunden pro Karte, 12-Wochen-Fenster ab Kartenstart.

## Preise

- `prices.js` ist die einzige Stelle für Preise.
- Offen: alte Preise für alle anderen Produkte (+5 €) und Bestätigung, welches Produkt 650 € kostet.
