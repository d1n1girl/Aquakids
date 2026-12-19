// Regeln für Stundenplanung, Absagen und 10er-Karten.
// Annahmen stehen in README.md unter "Annahmen". Zeiten in ms seit Epoche.

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const PROGRAM_WEEKS = 12;     // Zeitrahmen einer 10er-Karte
export const LESSONS_PER_CARD = 10;
export const FREE_CANCEL_HOURS = 24; // kostenlos absagen bis X Stunden vorher
export const BASE_CANCELS = 2;       // reguläre kostenlose Absagen
export const SICK_BONUS = 2;         // Bonus-Absagen bei Krankheit

// Stunde: { start: number, status: 'open' | 'done' | 'cancelled' }
// Karte:  { startDate: number, lessons: Stunde[], cancels: [{ at, sick }] }

export function canCancelFree(lessonStart, now) {
  return lessonStart - now >= FREE_CANCEL_HOURS * HOUR;
}

export function cancelBudget(card) {
  const normal = card.cancels.filter((c) => !c.sick).length;
  const sick = card.cancels.filter((c) => c.sick).length;
  return {
    normalLeft: Math.max(0, BASE_CANCELS - normal),
    sickLeft: Math.max(0, SICK_BONUS - sick),
  };
}

// Verschiebt alle offenen Stunden nach einer Absage um eine Woche nach hinten.
// Gibt zurück, ob die Karte innerhalb der 12 Wochen noch fertig wird.
export function cancelLesson(card, index, now, { sick = false } = {}) {
  const lesson = card.lessons[index];
  if (!lesson || lesson.status !== 'open') {
    return { ok: false, reason: 'Stunde nicht offen' };
  }
  if (!canCancelFree(lesson.start, now)) {
    return { ok: false, reason: 'Weniger als 24 Stunden vorher, nicht kostenlos' };
  }
  const budget = cancelBudget(card);
  if (sick && budget.sickLeft === 0) return { ok: false, reason: 'Kein Krankheits-Bonus mehr' };
  if (!sick && budget.normalLeft === 0) return { ok: false, reason: 'Keine regulären Absagen mehr' };

  lesson.status = 'cancelled';
  card.cancels.push({ at: now, sick });

  // Offene Stunden nach hinten schieben: jede um eine Woche.
  for (const l of card.lessons) {
    if (l.status === 'open' && l.start > lesson.start) l.start += WEEK;
  }

  const deadline = card.startDate + PROGRAM_WEEKS * WEEK;
  const lastOpen = Math.max(...card.lessons.filter((l) => l.status === 'open').map((l) => l.start), card.startDate);
  return { ok: true, fitsInWindow: lastOpen <= deadline };
}

// Prüft die Grundrechnung: 10 Stunden + Absagen müssen in 12 Wochen passen.
export function weeksNeeded(card) {
  return LESSONS_PER_CARD + card.cancels.length;
}
