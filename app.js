import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let cardId = null;

const showMsg = (text) => { $('msg').textContent = text; };
const fmt = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node, attrs);
  return node;
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithOtp({
    email: $('email').value.trim(),
    options: { emailRedirectTo: location.href },
  });
  $('login-msg').textContent = error ? error.message : 'Link per E-Mail verschickt.';
});

$('logout').addEventListener('click', () => sb.auth.signOut());

async function loadCard() {
  const { data, error } = await sb.from('cards').select('id, starts_on').order('created_at').limit(1);
  if (error) return showMsg(error.message);
  if (!data.length) {
    cardId = null;
    return showMsg('Noch keine 10er-Karte hinterlegt. Melde dich bei Nadine.');
  }
  cardId = data[0].id;
  $('card-info').textContent = `Karte gestartet am ${data[0].starts_on}`;
}

async function loadSlots() {
  const { data: closures } = await sb.from('closures').select('from_date, to_date, name');
  const isClosed = (iso) => {
    const day = iso.slice(0, 10);
    return (closures || []).find((c) => day >= c.from_date && day <= c.to_date);
  };
  const { data, error } = await sb.from('slot_overview').select('id, starts_at, ends_at, location_name')
    .eq('is_booked', false)
    .gte('starts_at', new Date().toISOString())
    .order('starts_at')
    .limit(100);
  const ul = $('slots');
  ul.replaceChildren();
  if (error) return showMsg(error.message);
  if (!data.length) ul.append(el('li', 'Gerade keine freien Termine.'));
  for (const s of data) {
    const btn = el('button', 'Buchen');
    btn.addEventListener('click', async () => {
      if (!cardId) return showMsg('Keine Karte hinterlegt.');
      const { error } = await sb.rpc('book_slot', { p_slot: s.id, p_card: cardId });
      showMsg(error ? error.message : 'Gebucht.');
      await refresh();
    });
    const closed = isClosed(s.starts_at);
    const li = el('li', fmt(s.starts_at) + (s.location_name ? ' · ' + s.location_name : '') + (closed ? ' · ' + (closed.name || 'geschlossen') : ''));
    if (closed) li.classList.add('closed');
    li.append(btn);
    ul.append(li);
  }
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
    const normal = el('button', 'Absagen');
    const sick = el('button', 'Krank absagen');
    const cancel = async (isSick) => {
      const { data: kind, error } = await sb.rpc('cancel_booking', { p_booking: b.id, p_sick: isSick });
      showMsg(error ? error.message : (kind === 'spaet' ? 'Abgesagt. Weniger als 24h vorher: die Stunde wird neu eingeplant.' : 'Abgesagt.'));
      await refresh();
    };
    normal.addEventListener('click', () => cancel(false));
    sick.addEventListener('click', () => cancel(true));
    const li = el('li', fmt(b.slots.starts_at) + ' ');
    li.append(normal, sick);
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

sb.auth.onAuthStateChange(() => render());
render();
