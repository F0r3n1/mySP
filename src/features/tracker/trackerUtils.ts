import type {
  FocusSession,
  Subject,
  SubtaskItem,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';

export interface SubjectColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const SUBJECT_COLOR_SWATCHES: SubjectColorSwatch[] = [
  { id: 'terracotta', label: 'Терракота', hex: '#946646' },
  { id: 'slate', label: 'Сланец', hex: '#58748A' },
  { id: 'sage', label: 'Шалфей', hex: '#587A60' },
  { id: 'ochre', label: 'Охра', hex: '#9E7847' },
  { id: 'clay', label: 'Коралл', hex: '#A8645C' },
  { id: 'graphite', label: 'Графит', hex: '#6B7280' },
  { id: 'plum', label: 'Тауп', hex: '#7D6478' },
  { id: 'olive', label: 'Олива', hex: '#7C7A52' },
];

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; shortLabel: string; colorVar: string; softBgVar: string }
> = {
  todo: {
    label: 'К выполнению',
    shortLabel: 'Сделать',
    colorVar: 'var(--ink-secondary)',
    softBgVar: 'var(--glass-surface-subtle)',
  },
  in_progress: {
    label: 'В работе',
    shortLabel: 'В работе',
    colorVar: 'var(--semantic-info)',
    softBgVar: 'var(--semantic-info-soft)',
  },
  done: {
    label: 'Готово',
    shortLabel: 'Готово',
    colorVar: 'var(--semantic-success)',
    softBgVar: 'var(--semantic-success-soft)',
  },
};

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; rank: number; colorVar: string; softBgVar: string }
> = {
  low: {
    label: 'Низкий',
    rank: 1,
    colorVar: 'var(--semantic-info)',
    softBgVar: 'var(--semantic-info-soft)',
  },
  medium: {
    label: 'Средний',
    rank: 2,
    colorVar: 'var(--semantic-warning)',
    softBgVar: 'var(--semantic-warning-soft)',
  },
  high: {
    label: 'Высокий',
    rank: 3,
    colorVar: 'var(--semantic-danger)',
    softBgVar: 'var(--semantic-danger-soft)',
  },
};

export interface SubjectMetrics {
  totalTasks: number;
  doneTasks: number;
  openTasks: number;
  taskCompletionPct: number;
  focusMinutesThisWeek: number;
  focusHoursThisWeek: number;
  goalHoursPerWeek: number;
  goalCompletionPct: number;
}

export interface TrackerSummary {
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  todoTasks: number;
  highPriorityOpen: number;
  completionPct: number;
  totalSubjects: number;
  weeklyFocusHours: number;
  totalWeeklyGoalHours: number;
}

export interface TaskFilterOptions {
  search?: string;
  subjectId?: string;
  priority?: TaskPriority | 'all';
  status?: TaskStatus | 'all';
}

const MONTH_SHORT_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

function formatLocalYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekBounds(referenceDate: Date = new Date()): { startMs: number; endMs: number } {
  const mondayOffset = (referenceDate.getDay() + 6) % 7;
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - mondayOffset,
    0,
    0,
    0,
    0
  );
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 6,
    23,
    59,
    59,
    999
  );
  return { startMs: start.getTime(), endMs: end.getTime() };
}

export function computeSubjectMetrics(
  subject: Subject,
  tasks: TaskItem[],
  focusSessions: FocusSession[],
  referenceDate: Date = new Date()
): SubjectMetrics {
  const subjectTasks = tasks.filter((t) => t.subjectId === subject.id);
  const totalTasks = subjectTasks.length;
  const doneTasks = subjectTasks.filter((t) => t.status === 'done').length;
  const openTasks = totalTasks - doneTasks;
  const taskCompletionPct = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

  const { startMs, endMs } = getWeekBounds(referenceDate);
  let focusMinutesThisWeek = 0;
  for (const session of focusSessions) {
    if (session.subjectId !== subject.id) continue;
    const ts = new Date(session.completedAt || session.startedAt).getTime();
    if (!Number.isNaN(ts) && ts >= startMs && ts <= endMs) {
      focusMinutesThisWeek += session.durationMinutes;
    }
  }

  const focusHoursThisWeek = Math.round((focusMinutesThisWeek / 60) * 10) / 10;
  const goalCompletionPct =
    subject.goalHoursPerWeek <= 0
      ? 0
      : Math.min(100, Math.round((focusHoursThisWeek / subject.goalHoursPerWeek) * 100));

  return {
    totalTasks,
    doneTasks,
    openTasks,
    taskCompletionPct,
    focusMinutesThisWeek,
    focusHoursThisWeek,
    goalHoursPerWeek: subject.goalHoursPerWeek,
    goalCompletionPct,
  };
}

export function computeTrackerSummary(
  subjects: Subject[],
  tasks: TaskItem[],
  focusSessions: FocusSession[],
  referenceDate: Date = new Date()
): TrackerSummary {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const inProgressTasks = tasks.filter((t) => t.status === 'in_progress').length;
  const todoTasks = tasks.filter((t) => t.status === 'todo').length;
  const highPriorityOpen = tasks.filter(
    (t) => t.status !== 'done' && t.priority === 'high'
  ).length;
  const completionPct = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);

  const { startMs, endMs } = getWeekBounds(referenceDate);
  let weeklyMinutes = 0;
  for (const session of focusSessions) {
    if (session.mode === 'short_break' || session.mode === 'long_break') continue;
    const ts = new Date(session.completedAt || session.startedAt).getTime();
    if (!Number.isNaN(ts) && ts >= startMs && ts <= endMs) {
      weeklyMinutes += session.durationMinutes;
    }
  }

  const weeklyFocusHours = Math.round((weeklyMinutes / 60) * 10) / 10;
  const totalWeeklyGoalHours = subjects.reduce((sum, s) => sum + (s.goalHoursPerWeek || 0), 0);

  return {
    totalTasks,
    doneTasks,
    inProgressTasks,
    todoTasks,
    highPriorityOpen,
    completionPct,
    totalSubjects: subjects.length,
    weeklyFocusHours,
    totalWeeklyGoalHours,
  };
}

export function filterAndSortTasks(
  tasks: TaskItem[],
  options: TaskFilterOptions = {}
): TaskItem[] {
  const { search = '', subjectId = 'all', priority = 'all', status = 'all' } = options;
  const query = search.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (subjectId !== 'all' && task.subjectId !== subjectId) return false;
    if (priority !== 'all' && task.priority !== priority) return false;
    if (status !== 'all' && task.status !== status) return false;
    if (query.length > 0) {
      const haystack = [
        task.title,
        task.description ?? '',
        ...task.subtasks.map((st) => st.title),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const statusOrder: Record<TaskStatus, number> = {
    in_progress: 0,
    todo: 1,
    done: 2,
  };

  return [...filtered].sort((a, b) => {
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    const prioDiff = TASK_PRIORITY_META[b.priority].rank - TASK_PRIORITY_META[a.priority].rank;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (prioDiff !== 0) return prioDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function groupTasksByStatus(tasks: TaskItem[]): Record<TaskStatus, TaskItem[]> {
  const groups: Record<TaskStatus, TaskItem[]> = {
    todo: [],
    in_progress: [],
    done: [],
  };
  for (const task of tasks) {
    groups[task.status].push(task);
  }
  return groups;
}

export function formatTaskDueLabel(
  dueDate?: string,
  dueTime?: string,
  status: TaskStatus = 'todo',
  today: Date = new Date()
): { label: string; isOverdue: boolean; isToday: boolean } | null {
  if (!dueDate) return null;

  const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayKey = formatLocalYMD(todayLocal);
  const tomorrowKey = formatLocalYMD(
    new Date(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate() + 1)
  );
  const yesterdayKey = formatLocalYMD(
    new Date(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate() - 1)
  );

  let dayPart: string;
  if (dueDate === todayKey) {
    dayPart = 'Сегодня';
  } else if (dueDate === tomorrowKey) {
    dayPart = 'Завтра';
  } else if (dueDate === yesterdayKey) {
    dayPart = 'Вчера';
  } else {
    const [, m, d] = dueDate.split('-').map(Number);
    dayPart = `${d} ${MONTH_SHORT_RU[(m || 1) - 1]}`;
  }

  const label = dueTime ? `${dayPart}, ${dueTime}` : dayPart;
  const isOverdue = status !== 'done' && dueDate < todayKey;
  const isToday = dueDate === todayKey;
  return { label, isOverdue, isToday };
}

export function suggestShortCode(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Zа-яА-ЯёЁ0-9]/g, '')
    .toUpperCase();
  return cleaned.slice(0, 3) || 'ПРД';
}

export function getSubtaskProgress(subtasks: SubtaskItem[]): {
  total: number;
  done: number;
  pct: number;
} {
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.done).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, pct };
}

export function toggleSubtaskInList(subtasks: SubtaskItem[], subtaskId: string): SubtaskItem[] {
  return subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s));
}

export function removeSubtaskFromList(subtasks: SubtaskItem[], subtaskId: string): SubtaskItem[] {
  return subtasks.filter((s) => s.id !== subtaskId);
}
