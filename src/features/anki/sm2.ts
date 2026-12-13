import type { AnkiCard, AnkiRating } from '../../types/domain';

export interface SM2ReviewResult {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const RELEARN_MINUTES = 10;
const MIN_EASE_FACTOR = 1.3;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure SM-2 Spaced Repetition calculation.
 * Maps Anki ratings ('again' | 'hard' | 'good' | 'easy') to next easeFactor,
 * intervalDays, repetitions, lapses, and ISO dueAt timestamp.
 */
export function computeNextReview(
  card: Pick<AnkiCard, 'easeFactor' | 'intervalDays' | 'repetitions' | 'lapses'>,
  rating: AnkiRating,
  nowDate: Date = new Date()
): SM2ReviewResult {
  const currentEase = Math.max(MIN_EASE_FACTOR, Number.isFinite(card.easeFactor) ? card.easeFactor : 2.5);
  const currentInterval = Math.max(0, Number.isFinite(card.intervalDays) ? card.intervalDays : 0);
  const currentReps = Math.max(0, Number.isFinite(card.repetitions) ? card.repetitions : 0);
  const currentLapses = Math.max(0, Number.isFinite(card.lapses) ? card.lapses : 0);

  if (rating === 'again') {
    const nextEase = Math.max(MIN_EASE_FACTOR, round2(currentEase - 0.2));
    return {
      easeFactor: nextEase,
      intervalDays: 0,
      repetitions: 0,
      lapses: currentLapses + 1,
      dueAt: new Date(nowDate.getTime() + RELEARN_MINUTES * 60 * 1000).toISOString(),
    };
  }

  let nextEase = currentEase;
  const nextReps = currentReps + 1;
  let nextInterval = 1;

  if (rating === 'hard') {
    nextEase = Math.max(MIN_EASE_FACTOR, round2(currentEase - 0.14));
    if (currentReps === 0) {
      nextInterval = 0.5;
    } else if (currentReps === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.max(currentInterval + 1, Math.round(currentInterval * 1.2));
    }
  } else if (rating === 'good') {
    nextEase = Math.max(MIN_EASE_FACTOR, round2(currentEase));
    if (currentReps === 0) {
      nextInterval = 1;
    } else if (currentReps === 1) {
      nextInterval = 6;
    } else {
      nextInterval = Math.max(currentInterval + 1, Math.round(currentInterval * nextEase));
    }
  } else {
    nextEase = Math.max(MIN_EASE_FACTOR, round2(currentEase + 0.1));
    if (currentReps === 0) {
      nextInterval = 4;
    } else if (currentReps === 1) {
      nextInterval = Math.max(7, Math.round(6 * 1.3));
    } else {
      nextInterval = Math.max(currentInterval + 2, Math.round(currentInterval * nextEase * 1.3));
    }
  }

  return {
    easeFactor: nextEase,
    intervalDays: nextInterval,
    repetitions: nextReps,
    lapses: currentLapses,
    dueAt: new Date(nowDate.getTime() + Math.round(nextInterval * DAY_MS)).toISOString(),
  };
}

/**
 * Formats an interval in days into a concise Russian label for rating buttons & badges.
 */
export function formatIntervalLabel(days: number, rating?: AnkiRating): string {
  if (rating === 'again' || days <= 0) {
    return '< 10 мин';
  }
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${hours} ч`;
  }
  if (days < 30) {
    return `${Math.round(days)} дн`;
  }
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30));
    return `${months} мес`;
  }
  const years = Number((days / 365).toFixed(1));
  return `${years} г`;
}

export function isCardDue(card: Pick<AnkiCard, 'dueAt'>, nowDate: Date = new Date()): boolean {
  const dueMs = new Date(card.dueAt).getTime();
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= nowDate.getTime();
}

export function getDeckMasteryPercent(cards: AnkiCard[]): number {
  if (cards.length === 0) return 0;
  const scoreSum = cards.reduce((acc, card) => {
    if (card.intervalDays >= 21 || card.repetitions >= 3) return acc + 1;
    if (card.repetitions === 2) return acc + 0.75;
    if (card.repetitions === 1) return acc + 0.4;
    return acc;
  }, 0);
  return Math.round((scoreSum / cards.length) * 100);
}
