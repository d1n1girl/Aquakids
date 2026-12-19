import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { PRICES } from './prices.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const TRIAL_MIN = 30;
let cardId = null;
let closures = [];

const showMsg = (text) => { $('msg').textContent = text; };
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

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!$('agb-ok').checked) return ($('login-msg').textContent = 'Bitte die AGB akzeptieren.');
  const { error } = await sb.auth.signInWithOtp({
    email: $('email').value.trim(),
    options: { emailRedirectTo: location.href },
  });
  $('login-msg').textContent = error ? error.message : 'Link per E-Mail verschickt. Damit bist du registriert.';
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
  showMsg(error ? error.message : 'Gespeichert.');
});

async function loadCard() {
  const { data, error } = await sb.from('cards').select('id, starts_on').order('created_at').limit(1);
  if (error) return showMsg(error.message);
  if (!data.length) {
    cardId = null;
    $('card-info').textContent = 'Keine 10er-Karte. Du kannst Kennenlernstunden buchen.';
    return;
  }
  cardId = data[0].id;
  $('card-info').textContent = `10er-Karte gestartet am ${data[0].starts_on}`;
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
  if (error) return showMsg(error.message);
  const free = data.filter((s) => s.kind === 'gruen' ? s.trials_taken < s.trial_capacity : !s.is_booked);
  if (!free.length) ul.append(el('li', 'Gerade keine freien Termine.'));

  for (const s of free) {
    const li = el('li', `${fmt(s.starts_at)}${s.location_name ? ' · ' + s.location_name : ''}`);
    const closed = closureFor(s.starts_at);
    if (closed) {
      li.classList.add('closed');
      li.append(' · ' + (closed.name || 'Ferien/Feiertag'));
    }
    if (s.kind === 'gruen') {
      li.classList.add('green');
      li.append(` · Kennenlern frei: ${s.trial_capacity - s.trials_taken} von ${s.trial_capacity}`);
      const taken = await takenStarts(s.id);
      for (let t = new Date(s.starts_at); t < new Date(s.ends_at); t = new Date(t.getTime() + TRIAL_MIN * 60000)) {
        if (taken.has(t.toISOString()) || t < new Date()) continue;
        const btn = el('button', `Kennenlern ${hhmm(t)}`);
        btn.addEventListener('click', async () => {
          const { error } = await sb.rpc('book_trial', { p_slot: s.id, p_starts: t.toISOString() });
          showMsg(error ? error.message : 'Kennenlernstunde gebucht.');
          await refresh();
        });
        li.append(btn);
      }
    } else if (cardId) {
      const btn = el('button', 'Buchen');
      btn.addEventListener('click', async () => {
        const { error } = await sb.rpc('book_slot', { p_slot: s.id, p_card: cardId });
        showMsg(error ? error.message : 'Gebucht.');
        await refresh();
      });
      li.append(btn);
    }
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
  if (error) return showMsg(error.message);
  if (!data.length) ul.append(el('li', 'Keine aktiven Termine.'));
  for (const b of data) {
    const li = el('li', fmt(b.slots.starts_at) + ' ');
    for (const [label, isSick] of [['Absagen', false], ['Krank absagen', true]]) {
      const btn = el('button', label);
      btn.addEventListener('click', async () => {
        const { data: kind, error } = await sb.rpc('cancel_booking', { p_booking: b.id, p_sick: isSick });
        showMsg(error ? error.message : (kind === 'spaet'
          ? 'Abgesagt. Unter 24h vorher: die Stunde wird neu eingeplant.'
          : 'Abgesagt.'));
        await refresh();
      });
      li.append(btn);
    }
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
  const ul = $('prices');
  ul.replaceChildren(...PRICES.map((p) => el('li', `${p.label}: ${p.price} €`)));
}

renderPrices();
sb.auth.onAuthStateChange(() => render());
render();
