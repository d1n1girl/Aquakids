import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, WEEK, canCancelFree, cancelsLeft, cancelLesson, nextFreeWeek } from './rules.js';

const start = Date.UTC(2026, 3, 6, 15); // Montag, 15:00 UTC
const makeCard = () => ({
  startDate: start,
  lessons: Array.from({ length: 10 }, (_, i) => ({ start: start + i * WEEK, status: 'open' })),
  cancels: [],
});
const now = start - 100 * HOUR;

test('24h-Regel: genau 24h vorher ist noch frei', () => {
  assert.equal(canCancelFree(start, start - 24 * HOUR), true);
  assert.equal(canCancelFree(start, start - 23 * HOUR), false);
});

test('Freie Absage schiebt restliche Stunden um eine Woche', () => {
  const card = makeCard();
  const r = cancelLesson(card, 0, start - 48 * HOUR);
  assert.equal(r.ok, true);
  assert.equal(r.late, false);
  assert.equal(card.lessons[0].status, 'cancelled');
  assert.equal(card.lessons[1].start, start + 2 * WEEK);
});

test('Späte Absage (<24h) hängt die Stunde ganz hinten an die Karte', () => {
  const card = makeCard();
  const r = cancelLesson(card, 0, start - HOUR);
  assert.equal(r.late, true);
  assert.equal(card.lessons[1].start, start + WEEK);           // Rest nicht verschoben
  assert.equal(card.lessons[10].start, start + 10 * WEEK);     // neue Stunde ganz hinten
  assert.equal(card.lessons[10].status, 'open');
});

test('Feiertage/Ferien werden beim Verschieben übersprungen', () => {
  const DAY_ = 24 * HOUR;
  const holiday = { from: start + 2 * WEEK - DAY_, to: start + 2 * WEEK + DAY_ };
  assert.equal(nextFreeWeek(start, [holiday]), start + WEEK);
  assert.equal(nextFreeWeek(start + WEEK, [holiday]), start + 3 * WEEK);
});

test('Maximal 2 Absagen pro Karte, egal ob regulär, krank oder spät', () => {
  const card = makeCard();
  assert.equal(cancelLesson(card, 0, now).ok, true);
  assert.equal(cancelLesson(card, 1, now, { sick: true }).ok, true);
  assert.equal(cancelsLeft(card), 0);
  assert.equal(cancelLesson(card, 2, now).ok, false);
});

test('Nach 2 freien Absagen bleibt die Karte im 12-Wochen-Fenster', () => {
  const card = makeCard();
  cancelLesson(card, 0, now);
  const r = cancelLesson(card, 1, now);
  assert.equal(r.fitsInWindow, true);
  assert.equal(card.lessons[9].start, start + 11 * WEEK);
});

import { addExtraLessons, MAX_EXTRA_LESSONS } from './rules.js';

test('Zusatzstunden erst nach der 10. Stunde', () => {
  const card = makeCard();
  assert.equal(addExtraLessons(card, 2, now).ok, false);
});

test('Nach der 10. Stunde: Pause, dann Zusatzstunden hinten dran, max 3', () => {
  const card = makeCard();
  const after = start + 10 * WEEK; // 10. Stunde liegt in der Vergangenheit
  const r = addExtraLessons(card, 5, after, { pauseWeeks: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.added, MAX_EXTRA_LESSONS);
  assert.equal(card.lessons.length, 13);
  // Letzte Stunde war Woche 9, Pause von 1 Woche, dann Woche 11
  assert.equal(card.lessons[10].start, start + 11 * WEEK);
  assert.equal(addExtraLessons(card, 1, after).ok, false);
});
