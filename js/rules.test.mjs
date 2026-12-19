import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, WEEK, canCancelFree, cancelsLeft, cancelLesson } from './rules.js';

const start = Date.UTC(2026, 3, 6, 15); // Montag, 15:00 UTC
const makeCard = () => ({
  startDate: start,
  lessons: Array.from({ length: 10 }, (_, i) => ({ start: start + i * WEEK, status: 'open' })),
  cancels: [],
});
const now = start - 100 * HOUR;

test('24h-Regel: genau 24h vorher ist noch kostenlos', () => {
  assert.equal(canCancelFree(start, start - 24 * HOUR), true);
  assert.equal(canCancelFree(start, start - 23 * HOUR), false);
});

test('Absage unter 24h wird abgelehnt', () => {
  const card = makeCard();
  assert.equal(cancelLesson(card, 0, start - HOUR).ok, false);
  assert.equal(card.lessons[0].status, 'open');
});

test('Absage verschiebt nachfolgende offene Stunden um eine Woche', () => {
  const card = makeCard();
  assert.equal(cancelLesson(card, 0, start - 48 * HOUR).ok, true);
  assert.equal(card.lessons[0].status, 'cancelled');
  assert.equal(card.lessons[1].start, start + 2 * WEEK);
});

test('Maximal 2 Absagen pro Karte, egal ob regulär oder krank', () => {
  const card = makeCard();
  assert.equal(cancelLesson(card, 0, now).ok, true);
  assert.equal(cancelLesson(card, 1, now, { sick: true }).ok, true);
  assert.equal(cancelsLeft(card), 0);
  assert.equal(cancelLesson(card, 2, now).ok, false);
});

test('Nach 2 Absagen bleibt die Karte im 12-Wochen-Fenster', () => {
  const card = makeCard();
  cancelLesson(card, 0, now);
  const r = cancelLesson(card, 1, now);
  assert.equal(r.fitsInWindow, true);
  assert.equal(card.lessons[9].start, start + 11 * WEEK);
});
