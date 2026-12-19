import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { PRICES } from './prices.js';

const NOCH_NICHT_VERBUNDEN = SUPABASE_URL.includes('DEINE-PROJEKT-ID') || SUPABASE_ANON_KEY.includes('DEIN-ANON-KEY');
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const TRIAL_MIN = 30;
let cardId = null;
let closures = [];
let modus = 'login'; // 'login' | 'register'

const setMsg = (id, text, art = 'fehler') => {
  const el = $(id);
  el.textContent = text;
  el.className = 'msg ' + (text ? art : '');
};
const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const hhmm = (d) => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

function el(tag, text = '', attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node, attrs);
  return node;
}

function closureFor(iso) {
  const day = iso.slice(0, 10);
  return closures.find((c) => day >= c.from_date && day <= c.to_date);
}

// Umschalten Anmelden / Registrieren
function setModus(neu) {
  modus = neu;
  const reg = neu === 'register';
  $('tab-login').setAttribute('aria-selected', String(!reg));
  $('tab-register').setAttribute('aria-selected', String(reg));
  $('name-feld').hidden = !reg;
  $('agb-feld').hidden = !reg;
  $('submit').textContent = reg ? 'Konto erstellen' : 'Anmelden';
  $('passwort').setAttribute('autocomplete', reg ? 'new-password' : 'current-password');
  setMsg('login-msg', '');
}
$('tab-login').addEventListener('click', () => setModus('login'));
$('tab-register').addEventListener('click', () => setModus('register'));

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('email').value.trim();
  const passwort = $('passwort').value;
  if (!email || passwort.length < 8) return setMsg('login-msg', 'Bitte E-Mail und ein Passwort mit mind. 8 Zeichen eingeben.');

  if (modus === 'login') {
    const { error } = await sb.auth.signInWithPassword({ email, password: passwort });
    return setMsg('login-msg', error ? 'Anmeldung fehlgeschlagen: E-Mail oder Passwort prüfen.' : '', 'ok');
  }

  if (!$('agb-ok').checked) return setMsg('login-msg', 'Bitte die AGB akzeptieren.');
  const name = $('name').value.trim();
  const handy = $('handy').value.trim();
  if (!name || handy.replace(/\D/g, '').length < 6) {
    return setMsg('login-msg', 'Bitte Name und eine Handynummer angeben.');
  }
  const { error } = await sb.auth.signUp({
    email,
    password: passwort,
    options: { data: { name, phone: handy }, emailRedirectTo: location.href },
  });
  if (error) return setMsg('login-msg', error.message);
  setMsg('login-msg', 'Konto erstellt. Bitte bestätige die E-Mail, dann kannst du dich anmelden.', 'ok');
});

$('vergessen').addEventListener('click', async () => {
  const email = $('email').value.trim();
  if (!email) return setMsg('login-msg', 'Bitte zuerst deine E-Mail eintragen.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href });
  setMsg('login-msg', error ? error.message : 'Link zum Zurücksetzen per E-Mail verschickt.', error ? 'fehler' : 'ok');
});

$('logout').addEventListener('click', () => sb.auth.signOut());

$('notify-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { data: { user } } = await sb.auth.getUser();
  const { error } = await sb.from('notify_requests').insert({
    customer_id: user.id,
    day: $('notify-day').value,
    kind: $('notify-kind').value,
  });
  setMsg('msg', error ? error.message : 'Gespeichert.', error ? 'fehler' : 'ok');
});

async function loadCard() {
  const { data, error } = await sb.from('cards').select('id, starts_on').order('created_at').limit(1);
  if (error) return setMsg('msg', error.message);
  if (!data.length) {
    cardId = null;
    $('card-info').textContent = 'Keine 10er-Karte. Kennenlernstunden sind buchbar.';
    return;
  }
  cardId = data[0].id;
  $('card-info').textContent = `10er-Karte seit ${data[0].starts_on}`;
}

async function loadSlots() {
  const { data: cl } = await sb.from('closures').select('from_date, to_date, name');
  closures = cl || [];
  const { data, error } = await sb.from('slot_overview')
    .select('id, starts_at, ends_at, kind, location_name, is_booked, trial_capacity, trials_taken')
    .gte('starts_at', new Date().toISOString())
    .order('starts_at')
    .limit(200);
  const ul = $('slots');
  ul.replaceChildren();
  if (error) return setMsg('msg', error.message);
  const free = data.filter((s) => s.kind === 'gruen' ? s.trials_taken < s.trial_capacity : !s.is_booked);
  if (!free.length) ul.append(el('li', 'Gerade keine freien Termine.'));

  for (const s of free) {
    const closed = closureFor(s.starts_at);
    const li = el('li', `${fmt(s.starts_at)}${s.location_name ? ' · ' + s.location_name : ''}`);
    if (closed) {
      li.classList.add('closed');
      li.append(el('span', closed.name || 'Ferien/Feiertag', { className: 'badge' }));
    }
    const aktion = el('div', '', { className: 'zeile' });
    if (s.kind === 'gruen') {
      li.classList.add('green');
      li.append(el('span', `Kennenlern frei: ${s.trial_capacity - s.trials_taken} von ${s.trial_capacity}`, { className: 'badge' }));
      const taken = await takenStarts(s.id);
      for (let t = new Date(s.starts_at); t < new Date(s.ends_at); t = new Date(t.getTime() + TRIAL_MIN * 60000)) {
        if (taken.has(t.toISOString()) || t < new Date()) continue;
        const btn = el('button', `Kennenlern ${hhmm(t)}`, { className: 'btn btn-klein' });
        btn.addEventListener('click', async () => {
          const { error } = await sb.rpc('book_trial', { p_slot: s.id, p_starts: t.toISOString() });
          setMsg('msg', error ? error.message : 'Kennenlernstunde gebucht.', error ? 'fehler' : 'ok');
          await refresh();
        });
        aktion.append(btn);
      }
    } else if (cardId) {
      const btn = el('button', 'Buchen', { className: 'btn btn-klein' });
      btn.addEventListener('click', async () => {
        const { error } = await sb.rpc('book_slot', { p_slot: s.id, p_card: cardId });
        setMsg('msg', error ? error.message : 'Gebucht.', error ? 'fehler' : 'ok');
        await refresh();
      });
      aktion.append(btn);
    }
    li.append(aktion);
    ul.append(li);
  }
}

async function takenStarts(slotId) {
  const { data } = await sb.from('trial_bookings').select('starts_at')
    .eq('slot_id', slotId).is('cancelled_at', null);
  return new Set((data || []).map((r) => r.starts_at));
}

async function loadBookings() {
  const { data, error } = await sb.from('bookings')
    .select('id, cancelled_at, sick, slots(starts_at)')
    .is('cancelled_at', null)
    .order('created_at');
  const ul = $('bookings');
  ul.replaceChildren();
  if (error) return setMsg('msg', error.message);
  if (!data.length) ul.append(el('li', 'Keine aktiven Termine.'));
  for (const b of data) {
    const li = el('li', fmt(b.slots.starts_at));
    const aktion = el('div', '', { className: 'zeile' });
    for (const [label, isSick] of [['Absagen', false], ['Krank absagen', true]]) {
      const btn = el('button', label, { className: 'btn btn-klein btn-ghost' });
      btn.addEventListener('click', async () => {
        const { data: kind, error } = await sb.rpc('cancel_booking', { p_booking: b.id, p_sick: isSick });
        setMsg('msg', error ? error.message : (kind === 'spaet'
          ? 'Abgesagt. Unter 24h vorher: die Stunde wird neu eingeplant.'
          : 'Abgesagt.'), error ? 'fehler' : 'ok');
        await refresh();
      });
      aktion.append(btn);
    }
    li.append(aktion);
    ul.append(li);
  }
}

async function refresh() {
  await loadCard();
  await loadSlots();
  await loadBookings();
}

async function render() {
  const { data: { session } } = await sb.auth.getSession();
  $('login').hidden = !!session;
  $('app').hidden = !session;
  if (session) await refresh();
}

function renderPrices() {
  // Preise sind im Portal nicht nötig, die Liste steht auf der Webseite.
  void PRICES;
}

// Eingaben merken, damit Refresh oder Zurück nichts löscht. Passwort wird NICHT gespeichert.
const FORM_KEY = 'aquakids-form';
function gespeicherteEingaben() {
  try { return JSON.parse(localStorage.getItem(FORM_KEY)) || {}; } catch { return {}; }
}
function speichereEingaben() {
  localStorage.setItem(FORM_KEY, JSON.stringify({
    modus,
    email: $('email').value,
    name: $('name').value,
    handy: $('handy').value,
    agb: $('agb-ok').checked,
  }));
}
const gespeichert = gespeicherteEingaben();
$('email').value = gespeichert.email || '';
$('name').value = gespeichert.name || '';
$('handy').value = gespeichert.handy || '';
$('agb-ok').checked = !!gespeichert.agb;
['email', 'name', 'handy'].forEach((id) => $(id).addEventListener('input', speichereEingaben));
$('agb-ok').addEventListener('change', speichereEingaben);
$('tab-login').addEventListener('click', speichereEingaben);
$('tab-register').addEventListener('click', speichereEingaben);

if (NOCH_NICHT_VERBUNDEN) {
  $('submit').disabled = true;
  $('login-msg').textContent = 'Portal noch nicht verbunden: Supabase-Werte in config.js fehlen.';
  $('login-msg').className = 'msg fehler';
}

renderPrices();
setModus(gespeichert.modus || 'login');
sb.auth.onAuthStateChange(() => render());
render();
