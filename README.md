# Aquakids

Planungs-App für Schwimmunterricht: Slots, Absagen, 10er-Karten, Rechnungen.

## Stand

- `js/rules.js`: Regeln für Absagen (24h-Frist, 2 reguläre + 2 Krankheits-Bonus, Verschiebung um eine Woche, 12-Wochen-Fenster). Getestet mit `node --test js/rules.test.mjs` (6/6 grün).
- `index.html`: Platzhalter. Noch keine Oberfläche.

## Noch nicht gebaut

- Kundenzugang mit Login (braucht ein Backend, z. B. Supabase oder Firebase).
- Stundenübersicht und Rechnungs-Download pro Kunde (Ziel: wichtigstes Feature).
- Upload von Rechnungen und Erinnerung an den Upload.
- Slot-Verwaltung (frei/belegt, Unterricht ab 14 bis 20 Uhr, ab April mehr Slots).
- Öffnungszeiten und Google Maps (braucht Datenquelle und API-Schlüssel).
- Benachrichtigungen (Absage, Änderung, Erinnerung).

## Annahmen (bitte prüfen)

- Stundenraster: täglich 14:00 bis 20:00 Uhr. Umgesetzt wird es noch nicht.
- Eine Stunde pro Woche, 10 Stunden pro Karte.
- Krankheits-Bonus gilt nur mit Absage mindestens 24 Stunden vorher.

## Widerspruch in den Regeln

10 Stunden + 4 Absagen = 14 Termine in 12 Wochen. Bei einer Stunde pro Woche passen nur 2 Absagen ins Fenster. Die Regel "2 reguläre + 2 Bonus" braucht also eine von zwei Änderungen:
1. Das Fenster auf 14 Wochen verlängern, oder
2. Bonus-Absagen dürfen über 12 Wochen hinaus gehen (der Code markiert das als `fitsInWindow: false`).

Welche Variante gilt, entscheidest du.

## Starten

`node --test js/rules.test.mjs`
