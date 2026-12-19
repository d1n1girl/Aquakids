// Regeln für Stundenplanung, Absagen und 10er-Karten.
// Zeiten in ms seit Epoche.

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const PROGRAM_WEEKS = 12;     // Zeitrahmen einer 10er-Karte
export const LESSONS_PER_CARD = 10;
export const FREE_CANCEL_HOURS = 24; // kostenlos absagen bis X Stunden vorher
export const CANCELS_PER_CARD = 2;   // gesamt, egal ob regulär oder krank

// Stunde: { start: number, status: 'open' | 'done' | 'cancelled' }
// Karte:  { startDate: number, lessons: Stunde[], cancels: [{ at, sick }] }

export function canCancelFree(lessonStart, now) {
  return lessonStart - now >= FREE_CANCEL_HOURS * HOUR;
}

export function cancelsLeft(card) {
  return Math.max(0, CANCELS_PER_CARD - card.cancels.length);
}

// Absage einer offenen Stunde. Offene Stunden danach rücken um eine Woche nach hinten.
export function cancelLesson(card, index, now, { sick = false } = {}) {
  const lesson = card.lessons[index];
  if (!lesson || lesson.status !== 'open') {
    return { ok: false, reason: 'Stunde nicht offen' };
  }
  if (!canCancelFree(lesson.start, now)) {
    return { ok: false, reason: 'Weniger als 24 Stunden vorher, nicht kostenlos' };
  }
  if (cancelsLeft(card) === 0) {
    return { ok: false, reason: 'Keine Absagen mehr auf dieser Karte' };
  }

  lesson.status = 'cancelled';
  card.cancels.push({ at: now, sick });

  for (const l of card.lessons) {
    if (l.status === 'open' && l.start > lesson.start) l.start += WEEK;
  }

  const deadline = card.startDate + PROGRAM_WEEKS * WEEK;
  const lastOpen = Math.max(...card.lessons.filter((l) => l.status === 'open').map((l) => l.start), card.startDate);
  return { ok: true, fitsInWindow: lastOpen <= deadline };
}
