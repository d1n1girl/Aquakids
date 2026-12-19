import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, WEEK, canCancelFree, cancelBudget, cancelLesson } from './rules.js';

const start = Date.UTC(2026, 3, 6, 15); // Montag, 15:00 UTC
function makeCard() {
  return {
    startDate: start,
    lessons: Array.from({ length: 10 }, (_, i) => ({ start: start + i * WEEK, status: 'open' })),
    cancels: [],
  };
}

test('24h-Regel: genau 24h vorher ist noch kostenlos', () => {
  assert.equal(canCancelFree(start, start - 24 * HOUR), true);
  assert.equal(canCancelFree(start, start - 23 * HOUR), false);
});

test('Absage unter 24h wird abgelehnt', () => {
  const card = makeCard();
  const res = cancelLesson(card, 0, start - HOUR);
  assert.equal(res.ok, false);
  assert.equal(card.lessons[0].status, 'open');
});

test('Absage verschiebt nachfolgende offene Stunden um eine Woche', () => {
  const card = makeCard();
  const res = cancelLesson(card, 0, start - 48 * HOUR);
  assert.equal(res.ok, true);
  assert.equal(card.lessons[0].status, 'cancelled');
  assert.equal(card.lessons[1].start, start + 2 * WEEK);
});

test('Nach 2 regulären Absagen ist Schluss', () => {
  const card = makeCard();
  const now = start - 100 * HOUR;
  assert.equal(cancelLesson(card, 0, now).ok, true);
  assert.equal(cancelLesson(card, 1, now).ok, true);
  assert.equal(cancelLesson(card, 2, now).ok, false);
  assert.deepEqual(cancelBudget(card), { normalLeft: 0, sickLeft: 2 });
});

test('Krankheits-Bonus greift separat', () => {
  const card = makeCard();
  const now = start - 100 * HOUR;
  cancelLesson(card, 0, now);
  cancelLesson(card, 1, now);
  assert.equal(cancelLesson(card, 2, now, { sick: true }).ok, true);
  assert.deepEqual(cancelBudget(card), { normalLeft: 0, sickLeft: 1 });
});

test('Fenster 12 Wochen: vierte Absage sprengt es', () => {
  const card = makeCard();
  const now = start - 100 * HOUR;
  cancelLesson(card, 0, now);
  cancelLesson(card, 1, now);
  const r = cancelLesson(card, 2, now, { sick: true });
  const r2 = cancelLesson(card, 3, now, { sick: true });
  assert.equal(r.fitsInWindow, true);
  assert.equal(r2.fitsInWindow, false);
});
