import { describe, expect, it } from 'vitest';
import type { CalendarEvent, TaskItem } from '../../types/domain';
import {
  formatCalendarHeading,
  formatDateKey,
  getItemsForDate,
  getMondayWeekdayIndex,
  getMonthGrid,
  getWeekRange,
  layoutDayTimedEvents,
  mergeCalendarItems,
} from './calendarUtils';

describe('calendarUtils', () => {
  describe('getMonthGrid', () => {
    it('generates a 42-cell Monday-first grid with exact current-month days', () => {
      const today = new Date(2026, 11, 13); // 13 Dec 2026 (Sunday)
      const grid = getMonthGrid(2026, 11, today); // December 2026

      expect(grid).toHaveLength(42);
      // Dec 1, 2026 is Tuesday, so Monday Nov 30 is first cell
      expect(grid[0].dateKey).toBe('2026-11-30');
      expect(grid[0].inCurrentMonth).toBe(false);
      expect(getMondayWeekdayIndex(grid[0].date)).toBe(0);

      expect(grid[1].dateKey).toBe('2026-12-01');
      expect(grid[1].inCurrentMonth).toBe(true);

      const decDays = grid.filter((c) => c.inCurrentMonth);
      expect(decDays).toHaveLength(31);
      expect(decDays[0].dayOfMonth).toBe(1);
      expect(decDays[30].dayOfMonth).toBe(31);

      const todayCell = grid.find((c) => c.dateKey === '2026-12-13');
      expect(todayCell?.isToday).toBe(true);
      expect(todayCell?.isWeekend).toBe(true);

      // Last cell must be Sunday
      expect(getMondayWeekdayIndex(grid[41].date)).toBe(6);
    });

    it('handles leap-year February correctly', () => {
      const leapGrid = getMonthGrid(2024, 1, new Date(2024, 1, 1));
      const normalGrid = getMonthGrid(2026, 1, new Date(2026, 1, 1));

      expect(leapGrid.filter((c) => c.inCurrentMonth)).toHaveLength(29);
      expect(normalGrid.filter((c) => c.inCurrentMonth)).toHaveLength(28);
    });
  });

  describe('getWeekRange', () => {
    it('computes Monday-Sunday range for mid-week and Sunday dates', () => {
      const wed = new Date(2026, 11, 9);
      const wedRange = getWeekRange(wed);

      expect(formatDateKey(wedRange.start)).toBe('2026-12-07');
      expect(formatDateKey(wedRange.end)).toBe('2026-12-13');
      expect(wedRange.days).toHaveLength(7);
      expect(wedRange.days.map(formatDateKey)).toEqual([
        '2026-12-07',
        '2026-12-08',
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
      ]);

      const sun = new Date(2026, 11, 13);
      const sunRange = getWeekRange(sun);
      expect(formatDateKey(sunRange.start)).toBe('2026-12-07');
      expect(formatDateKey(sunRange.end)).toBe('2026-12-13');
    });

    it('formats headings for month, week, and day modes in Russian', () => {
      expect(formatCalendarHeading(new Date(2026, 11, 13), 'month')).toBe('Декабрь 2026');
      expect(formatCalendarHeading(new Date(2026, 11, 9), 'week')).toBe('7–13 декабря 2026');
      expect(formatCalendarHeading(new Date(2026, 10, 30), 'week')).toBe(
        '30 ноя — 6 дек 2026'
      );
      expect(formatCalendarHeading(new Date(2026, 11, 13), 'day')).toBe(
        '13 декабря 2026, воскресенье'
      );
    });
  });

  describe('mergeCalendarItems', () => {
    const sampleEvents: CalendarEvent[] = [
      {
        id: 'evt-1',
        title: 'Лекция по математике',
        date: '2026-12-13',
        startTime: '10:00',
        endTime: '11:30',
        subjectId: 'subj-math',
        kind: 'class',
      },
      {
        id: 'evt-2',
        title: 'Защита проекта',
        date: '2026-12-13',
        startTime: '18:00',
        endTime: '19:00',
        subjectId: 'subj-cs',
        kind: 'exam',
      },
      {
        id: 'evt-3',
        title: 'Прогулка',
        date: '2026-12-14',
        startTime: '20:00',
        endTime: '21:00',
        kind: 'personal',
      },
    ];

    const sampleTasks: TaskItem[] = [
      {
        id: 'task-timed',
        title: 'Сдать лабораторную',
        subjectId: 'subj-cs',
        status: 'in_progress',
        priority: 'high',
        dueDate: '2026-12-13',
        dueTime: '14:30',
        subtasks: [],
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'task-untimed',
        title: 'Повторить билеты',
        subjectId: 'subj-math',
        status: 'todo',
        priority: 'medium',
        dueDate: '2026-12-13',
        subtasks: [],
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'task-no-due',
        title: 'Задача без срока',
        subjectId: 'subj-math',
        status: 'todo',
        priority: 'low',
        subtasks: [],
        createdAt: '2026-12-10T10:00:00Z',
      },
    ];

    it('merges events and tasks with dueDate in chronological order and skips tasks without dueDate', () => {
      const merged = mergeCalendarItems(sampleEvents, sampleTasks);
      const dec13 = getItemsForDate(merged, '2026-12-13');

      expect(dec13.map((i) => i.title)).toEqual([
        'Лекция по математике',
        'Сдать лабораторную',
        'Защита проекта',
        'Повторить билеты',
      ]);
      expect(dec13.map((i) => i.itemType)).toEqual([
        'event',
        'task-deadline',
        'event',
        'task-deadline',
      ]);

      // Task without dueDate must not appear anywhere
      const allTitles = Array.from(merged.values())
        .flat()
        .map((i) => i.title);
      expect(allTitles).not.toContain('Задача без срока');
    });

    it('filters accurately by subjectId, eventKind, and includeTasks', () => {
      const onlyMath = mergeCalendarItems(sampleEvents, sampleTasks, { subjectId: 'subj-math' });
      expect(getItemsForDate(onlyMath, '2026-12-13').map((i) => i.title)).toEqual([
        'Лекция по математике',
        'Повторить билеты',
      ]);
      expect(getItemsForDate(onlyMath, '2026-12-14')).toEqual([]);

      const onlyExams = mergeCalendarItems(sampleEvents, sampleTasks, { eventKind: 'exam' });
      expect(getItemsForDate(onlyExams, '2026-12-13').map((i) => i.title)).toEqual([
        'Защита проекта',
      ]);

      const withoutTasks = mergeCalendarItems(sampleEvents, sampleTasks, { includeTasks: false });
      expect(getItemsForDate(withoutTasks, '2026-12-13').map((i) => i.itemType)).toEqual([
        'event',
        'event',
      ]);
    });
  });

  describe('layoutDayTimedEvents', () => {
    it('places overlapping events into adjacent columns', () => {
      const merged = mergeCalendarItems(
        [
          {
            id: 'a',
            title: 'A',
            date: '2026-12-13',
            startTime: '10:00',
            endTime: '12:00',
            kind: 'class',
          },
          {
            id: 'b',
            title: 'B',
            date: '2026-12-13',
            startTime: '11:00',
            endTime: '13:00',
            kind: 'study',
          },
          {
            id: 'c',
            title: 'C',
            date: '2026-12-13',
            startTime: '15:00',
            endTime: '16:00',
            kind: 'personal',
          },
        ],
        []
      );

      const dayEvents = getItemsForDate(merged, '2026-12-13').filter(
        (i) => i.itemType === 'event'
      );
      const layout = layoutDayTimedEvents(dayEvents, 8, 22, 60);

      expect(layout).toHaveLength(3);
      const a = layout.find((x) => x.item.id === 'a')!;
      const b = layout.find((x) => x.item.id === 'b')!;
      const c = layout.find((x) => x.item.id === 'c')!;

      expect(a.totalColumns).toBe(2);
      expect(b.totalColumns).toBe(2);
      expect(a.column).not.toBe(b.column);
      expect(c.totalColumns).toBe(1);
      expect(c.column).toBe(0);
    });
  });
});
