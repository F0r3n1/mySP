import { describe, expect, it } from 'vitest';
import type { FocusSession, Subject, TaskItem } from '../../types/domain';
import {
  computeSubjectMetrics,
  computeTrackerSummary,
  filterAndSortTasks,
  formatTaskDueLabel,
  groupTasksByStatus,
  suggestShortCode,
} from './trackerUtils';

describe('trackerUtils', () => {
  const mathSubject: Subject = {
    id: 'subj-math',
    name: 'Математика',
    shortCode: 'МАТ',
    color: '#946646',
    goalHoursPerWeek: 6,
    createdAt: '2026-12-01T10:00:00Z',
  };

  const csSubject: Subject = {
    id: 'subj-cs',
    name: 'Информатика',
    shortCode: 'ИНФ',
    color: '#58748A',
    goalHoursPerWeek: 4,
    createdAt: '2026-12-01T10:00:00Z',
  };

  const sampleTasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Интегралы',
      description: 'Метод подстановки',
      subjectId: 'subj-math',
      status: 'done',
      priority: 'medium',
      dueDate: '2026-12-10',
      subtasks: [],
      createdAt: '2026-12-08T10:00:00Z',
      completedAt: '2026-12-10T10:00:00Z',
    },
    {
      id: 't2',
      title: 'Стереометрия',
      subjectId: 'subj-math',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2026-12-13',
      dueTime: '19:00',
      subtasks: [{ id: 'st-1', title: 'Призма', done: false }],
      createdAt: '2026-12-09T10:00:00Z',
    },
    {
      id: 't3',
      title: 'Графы BFS',
      subjectId: 'subj-cs',
      status: 'todo',
      priority: 'low',
      dueDate: '2026-12-15',
      subtasks: [],
      createdAt: '2026-12-10T10:00:00Z',
    },
  ];

  // Reference date: Sunday 2026-12-13 (week is Dec 7 .. Dec 13)
  const refDate = new Date(2026, 11, 13, 12, 0, 0);

  const sampleSessions: FocusSession[] = [
    {
      id: 'fs-1',
      subjectId: 'subj-math',
      mode: 'pomodoro',
      durationMinutes: 90,
      startedAt: new Date(2026, 11, 9, 10, 0).toISOString(),
      completedAt: new Date(2026, 11, 9, 11, 30).toISOString(),
    },
    {
      id: 'fs-old',
      subjectId: 'subj-math',
      mode: 'deep',
      durationMinutes: 120,
      startedAt: new Date(2026, 11, 2, 10, 0).toISOString(),
      completedAt: new Date(2026, 11, 2, 12, 0).toISOString(), // previous week!
    },
    {
      id: 'fs-2',
      subjectId: 'subj-cs',
      mode: 'pomodoro',
      durationMinutes: 60,
      startedAt: new Date(2026, 11, 12, 14, 0).toISOString(),
      completedAt: new Date(2026, 11, 12, 15, 0).toISOString(),
    },
  ];

  it('computes per-subject task completion and weekly focus hours', () => {
    const mathMetrics = computeSubjectMetrics(mathSubject, sampleTasks, sampleSessions, refDate);
    expect(mathMetrics.totalTasks).toBe(2);
    expect(mathMetrics.doneTasks).toBe(1);
    expect(mathMetrics.openTasks).toBe(1);
    expect(mathMetrics.taskCompletionPct).toBe(50);
    expect(mathMetrics.focusMinutesThisWeek).toBe(90);
    expect(mathMetrics.focusHoursThisWeek).toBe(1.5);
    expect(mathMetrics.goalCompletionPct).toBe(25);
  });

  it('computes overall tracker summary correctly', () => {
    const summary = computeTrackerSummary(
      [mathSubject, csSubject],
      sampleTasks,
      sampleSessions,
      refDate
    );
    expect(summary.totalTasks).toBe(3);
    expect(summary.doneTasks).toBe(1);
    expect(summary.inProgressTasks).toBe(1);
    expect(summary.todoTasks).toBe(1);
    expect(summary.highPriorityOpen).toBe(1);
    expect(summary.completionPct).toBe(33);
    expect(summary.weeklyFocusHours).toBe(2.5);
    expect(summary.totalWeeklyGoalHours).toBe(10);
  });

  it('filters by search (including subtask titles), subject, priority, and groups by status', () => {
    const bySubtask = filterAndSortTasks(sampleTasks, { search: 'Призма' });
    expect(bySubtask.map((t) => t.id)).toEqual(['t2']);

    const bySubject = filterAndSortTasks(sampleTasks, { subjectId: 'subj-cs' });
    expect(bySubject.map((t) => t.id)).toEqual(['t3']);

    const grouped = groupTasksByStatus(sampleTasks);
    expect(grouped.todo.map((t) => t.id)).toEqual(['t3']);
    expect(grouped.in_progress.map((t) => t.id)).toEqual(['t2']);
    expect(grouped.done.map((t) => t.id)).toEqual(['t1']);
  });

  it('formats Russian due labels and overdue status accurately', () => {
    const today = new Date(2026, 11, 13);
    expect(formatTaskDueLabel('2026-12-13', '19:00', 'in_progress', today)).toEqual({
      label: 'Сегодня, 19:00',
      isOverdue: false,
      isToday: true,
    });
    expect(formatTaskDueLabel('2026-12-12', undefined, 'todo', today)).toEqual({
      label: 'Вчера',
      isOverdue: true,
      isToday: false,
    });
    expect(formatTaskDueLabel('2026-12-12', undefined, 'done', today)?.isOverdue).toBe(false);
    expect(suggestShortCode('Биология')).toBe('БИО');
  });
});
