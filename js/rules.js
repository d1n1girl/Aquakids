// Regeln für Stundenplanung, Absagen und 10er-Karten.
// Zeiten in ms seit Epoche. closures: [{ from, to }] (inklusive Tage, ms).

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const PROGRAM_WEEKS = 12;     // Zeitrahmen einer 10er-Karte
export const LESSONS_PER_CARD = 10;
export const FREE_CANCEL_HOURS = 24; // kostenlos absagen bis X Stunden vorher
export const CANCELS_PER_CARD = 2;   // gesamt, egal ob regulär oder krank

// Stunde: { start, status: 'open' | 'done' | 'cancelled', late?: boolean }
// Karte:  { startDate, lessons: Stunde[], cancels: [{ at, sick, late }] }

export function canCancelFree(lessonStart, now) {
  return lessonStart - now >= FREE_CANCEL_HOURS * HOUR;
}

export function cancelsLeft(card) {
  return Math.max(0, CANCELS_PER_CARD - card.cancels.length);
}

// Nächste Woche, die nicht in Ferien oder Feiertagen liegt.
export function nextFreeWeek(t, closures = []) {
  let next = t + WEEK;
  while (closures.some((c) => next >= c.from && next <= c.to)) next += WEEK;
  return next;
}

// Absage einer offenen Stunde.
// Frei (>= 24h vorher): Restliche offene Stunden rücken um eine Woche nach hinten.
// Spät (< 24h vorher): Stunde wird nicht nachgeschoben, sondern hängt ganz hinten an der Karte dran.
export function cancelLesson(card, index, now, { sick = false, closures = [] } = {}) {
  const lesson = card.lessons[index];
  if (!lesson || lesson.status !== 'open') {
    return { ok: false, reason: 'Stunde nicht offen' };
  }
  if (cancelsLeft(card) === 0) {
    return { ok: false, reason: 'Keine Absagen mehr auf dieser Karte' };
  }

  const late = !canCancelFree(lesson.start, now);
  lesson.status = 'cancelled';
  card.cancels.push({ at: now, sick, late });

  if (late) {
    const last = Math.max(...card.lessons.map((l) => l.start));
    card.lessons.push({ start: nextFreeWeek(last, closures), status: 'open', late: false });
  } else {
    for (const l of card.lessons) {
      if (l.status === 'open' && l.start > lesson.start) l.start = nextFreeWeek(l.start, closures);
    }
  }

  const deadline = card.startDate + PROGRAM_WEEKS * WEEK;
  const lastOpen = Math.max(...card.lessons.filter((l) => l.status === 'open').map((l) => l.start), card.startDate);
  return { ok: true, late, fitsInWindow: lastOpen <= deadline };
}

export const MAX_EXTRA_LESSONS = 3; // Zusatzstunden nach der 10. Stunde

// Zusatzstunden hinten dran, nach einer Pause.
// pauseWeeks = freie Wochen zwischen der letzten Stunde und der ersten Zusatzstunde.
// Voraussetzung: die 10. Stunde liegt in der Vergangenheit.
export function addExtraLessons(card, count, now, { closures = [], pauseWeeks = 1 } = {}) {
  const used = card.extras || 0;
  const n = Math.min(count, MAX_EXTRA_LESSONS - used);
  if (n <= 0) return { ok: false, reason: 'Keine Zusatzstunden mehr' };

  const tenth = card.lessons[LESSONS_PER_CARD - 1];
  if (!tenth || tenth.start > now) return { ok: false, reason: 'Pause erst nach der 10. Stunde' };

  let next = Math.max(...card.lessons.map((l) => l.start));
  for (let i = 0; i <= pauseWeeks; i++) next = nextFreeWeek(next, closures);

  for (let i = 0; i < n; i++) {
    card.lessons.push({ start: next, status: 'open', extra: true });
    next = nextFreeWeek(next, closures);
  }
  card.extras = used + n;

  const deadline = card.startDate + PROGRAM_WEEKS * WEEK;
  const lastOpen = Math.max(...card.lessons.filter((l) => l.status === 'open').map((l) => l.start));
  return { ok: true, added: n, fitsInWindow: lastOpen <= deadline };
}
