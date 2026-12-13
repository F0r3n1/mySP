import { describe, expect, it } from 'vitest';
import { parseCardsImport, serializeCardsToCsv, serializeCardsToJson } from './ankiIO';
import { computeNextReview, formatIntervalLabel, getDeckMasteryPercent, isCardDue } from './sm2';
import type { AnkiCard } from '../../types/domain';

const BASE_NOW = new Date('2026-12-13T12:00:00.000Z');

function makeCard(overrides: Partial<AnkiCard> = {}): AnkiCard {
  return {
    id: 'card-test',
    deckId: 'deck-test',
    front: 'Вопрос',
    back: 'Ответ',
    tags: ['тест'],
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueAt: BASE_NOW.toISOString(),
    createdAt: BASE_NOW.toISOString(),
    ...overrides,
  };
}

describe('SM-2 spaced repetition engine', () => {
  it('computes initial intervals for again, hard, good, and easy on a new card', () => {
    const freshCard = makeCard();

    const againRes = computeNextReview(freshCard, 'again', BASE_NOW);
    expect(againRes.intervalDays).toBe(0);
    expect(againRes.repetitions).toBe(0);
    expect(againRes.lapses).toBe(1);
    expect(againRes.easeFactor).toBe(2.3);
    expect(new Date(againRes.dueAt).getTime()).toBe(BASE_NOW.getTime() + 10 * 60 * 1000);

    const hardRes = computeNextReview(freshCard, 'hard', BASE_NOW);
    expect(hardRes.intervalDays).toBe(0.5);
    expect(hardRes.repetitions).toBe(1);
    expect(hardRes.lapses).toBe(0);
    expect(hardRes.easeFactor).toBe(2.36);

    const goodRes = computeNextReview(freshCard, 'good', BASE_NOW);
    expect(goodRes.intervalDays).toBe(1);
    expect(goodRes.repetitions).toBe(1);
    expect(goodRes.lapses).toBe(0);
    expect(goodRes.easeFactor).toBe(2.5);
    expect(goodRes.dueAt).toBe('2026-12-14T12:00:00.000Z');

    const easyRes = computeNextReview(freshCard, 'easy', BASE_NOW);
    expect(easyRes.intervalDays).toBe(4);
    expect(easyRes.repetitions).toBe(1);
    expect(easyRes.lapses).toBe(0);
    expect(easyRes.easeFactor).toBe(2.6);
    expect(easyRes.dueAt).toBe('2026-12-17T12:00:00.000Z');
  });

  it('progresses through second and subsequent SM-2 repetitions accurately', () => {
    const afterFirstGood = makeCard({
      repetitions: 1,
      intervalDays: 1,
      easeFactor: 2.5,
    });

    const secondGood = computeNextReview(afterFirstGood, 'good', BASE_NOW);
    expect(secondGood.repetitions).toBe(2);
    expect(secondGood.intervalDays).toBe(6);
    expect(secondGood.easeFactor).toBe(2.5);

    const thirdGood = computeNextReview(
      makeCard({
        repetitions: secondGood.repetitions,
        intervalDays: secondGood.intervalDays,
        easeFactor: secondGood.easeFactor,
      }),
      'good',
      BASE_NOW
    );
    expect(thirdGood.repetitions).toBe(3);
    expect(thirdGood.intervalDays).toBe(15);

    const thirdHard = computeNextReview(
      makeCard({ repetitions: 2, intervalDays: 6, easeFactor: 2.5 }),
      'hard',
      BASE_NOW
    );
    expect(thirdHard.intervalDays).toBe(7);
    expect(thirdHard.repetitions).toBe(3);

    const thirdEasy = computeNextReview(
      makeCard({ repetitions: 2, intervalDays: 6, easeFactor: 2.5 }),
      'easy',
      BASE_NOW
    );
    expect(thirdEasy.intervalDays).toBe(20);
    expect(thirdEasy.easeFactor).toBe(2.6);
  });

  it('enforces the easeFactor floor of 1.3 across repeated failures and hard ratings', () => {
    let card = makeCard({ easeFactor: 1.45, repetitions: 3, intervalDays: 12 });

    const lapse1 = computeNextReview(card, 'again', BASE_NOW);
    expect(lapse1.easeFactor).toBe(1.3);

    card = makeCard({ ...lapse1 });
    const lapse2 = computeNextReview(card, 'again', BASE_NOW);
    expect(lapse2.easeFactor).toBe(1.3);

    const hardAtFloor = computeNextReview(makeCard({ easeFactor: 1.32 }), 'hard', BASE_NOW);
    expect(hardAtFloor.easeFactor).toBe(1.3);
  });

  it('resets repetitions to 0 and increments lapses on lapse (again)', () => {
    const matureCard = makeCard({
      repetitions: 5,
      intervalDays: 42,
      easeFactor: 2.6,
      lapses: 1,
    });

    const res = computeNextReview(matureCard, 'again', BASE_NOW);
    expect(res.repetitions).toBe(0);
    expect(res.intervalDays).toBe(0);
    expect(res.lapses).toBe(2);
    expect(res.easeFactor).toBe(2.4);
  });

  it('formats human-readable Russian interval hints', () => {
    expect(formatIntervalLabel(0, 'again')).toBe('< 10 мин');
    expect(formatIntervalLabel(0.5, 'hard')).toBe('12 ч');
    expect(formatIntervalLabel(1, 'good')).toBe('1 дн');
    expect(formatIntervalLabel(4, 'easy')).toBe('4 дн');
    expect(formatIntervalLabel(6, 'good')).toBe('6 дн');
    expect(formatIntervalLabel(45, 'good')).toBe('2 мес');
    expect(formatIntervalLabel(400, 'easy')).toBe('1.1 г');
  });

  it('checks card due status and deck mastery percentage', () => {
    const pastCard = makeCard({ dueAt: '2026-12-13T11:59:00.000Z' });
    const futureCard = makeCard({ dueAt: '2026-12-14T12:00:00.000Z' });
    expect(isCardDue(pastCard, BASE_NOW)).toBe(true);
    expect(isCardDue(futureCard, BASE_NOW)).toBe(false);

    expect(getDeckMasteryPercent([])).toBe(0);
    expect(
      getDeckMasteryPercent([
        makeCard({ repetitions: 0, intervalDays: 0 }),
        makeCard({ repetitions: 3, intervalDays: 25 }),
      ])
    ).toBe(50);
  });

  it('serializes and parses CSV and JSON flashcard payloads', () => {
    const cards = [
      makeCard({
        front: 'Что такое O(log n)?',
        back: 'Логарифмическая сложность, например бинарный поиск',
        hint: 'Деление пополам',
        tags: ['алгоритмы', 'поиск'],
      }),
    ];

    const csv = serializeCardsToCsv(cards);
    const parsedFromCsv = parseCardsImport(csv);
    expect(parsedFromCsv).toHaveLength(1);
    expect(parsedFromCsv[0]).toEqual({
      front: 'Что такое O(log n)?',
      back: 'Логарифмическая сложность, например бинарный поиск',
      hint: 'Деление пополам',
      tags: ['алгоритмы', 'поиск'],
    });

    const json = serializeCardsToJson(cards, 'CS Deck');
    const parsedFromJson = parseCardsImport(json);
    expect(parsedFromJson).toHaveLength(1);
    expect(parsedFromJson[0].front).toBe('Что такое O(log n)?');
  });
});
