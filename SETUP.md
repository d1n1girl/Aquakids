# Setup Kundenportal (Checkliste)

1. Supabase-SQL-Editor: Inhalt von `supabase/schema.sql` einfügen, **Run**.
2. Supabase → Project Settings → API: **Project URL** und **anon public key** kopieren.
3. `config.js`: beide Werte eintragen, speichern.
4. GitHub → Repo `Aquakids` → Settings → Pages: Branch `claude/initial-skeleton`, Ordner `/ (root)`, **Save**.
5. Test:
   - Registrieren mit Name, Handynummer, E-Mail, Passwort, AGB-Häkchen.
   - Bestätigungs-Mail öffnen, dann anmelden.
   - Als Karteninhaber: Termin buchen, absagen (Frist 24 h).
   - Kennenlernstunde auf einem grünen Slot buchen.

Der Hinweis "Portal noch nicht verbunden" erscheint, solange Schritt 3 fehlt.
