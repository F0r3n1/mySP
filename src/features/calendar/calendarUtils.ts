import type {
  CalendarEvent,
  CalendarEventKind,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';

export type CalendarViewMode = 'month' | 'week' | 'day';
export type CalendarEventFilterKind = 'all' | CalendarEventKind;

export const WEEKDAY_SHORT_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export const WEEKDAY_FULL_RU = [
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
  'воскресенье',
] as const;

export const MONTH_NAMES_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

export const MONTH_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

export const MONTH_SHORT_RU = [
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

export const EVENT_KIND_META: Record<
  CalendarEventKind,
  { label: string; colorVar: string; softBgVar: string }
> = {
  class: {
    label: 'Занятие',
    colorVar: 'var(--semantic-info)',
    softBgVar: 'var(--semantic-info-soft)',
  },
  study: {
    label: 'Учёба',
    colorVar: 'var(--semantic-success)',
    softBgVar: 'var(--semantic-success-soft)',
  },
  exam: {
    label: 'Экзамен',
    colorVar: 'var(--semantic-danger)',
    softBgVar: 'var(--semantic-danger-soft)',
  },
  personal: {
    label: 'Личное',
    colorVar: 'var(--semantic-warning)',
    softBgVar: 'var(--semantic-warning-soft)',
  },
};

export interface MonthGridCell {
  date: Date;
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

export interface WeekRange {
  start: Date;
  end: Date;
  days: Date[];
}

export interface CalendarEventItem {
  itemType: 'event';
  id: string;
  eventId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  eventKind: CalendarEventKind;
  subjectId?: string;
  location?: string;
  notes?: string;
  sortMinutes: number;
  event: CalendarEvent;
}

export interface CalendarTaskDeadlineItem {
  itemType: 'task-deadline';
  id: string;
  taskId: string;
  title: string;
  date: string;
  time: string;
  hasExplicitTime: boolean;
  subjectId: string;
  priority: TaskPriority;
  status: TaskStatus;
  sortMinutes: number;
  task: TaskItem;
}

export type CalendarAgendaItem = CalendarEventItem | CalendarTaskDeadlineItem;

export interface MergeCalendarOptions {
  subjectId?: string;
  eventKind?: CalendarEventFilterKind;
  includeTasks?: boolean;
}

export interface PositionedEventItem {
  item: CalendarEventItem;
  topPx: number;
  heightPx: number;
  column: number;
  totalColumns: number;
}

/** Formats a local Date into YYYY-MM-DD without UTC timezone drift. */
export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Parses YYYY-MM-DD into a local midnight Date. */
export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/** Returns a new Date offset by N local days. */
export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
  return next;
}

/** Returns a new Date offset by N months, clamping day to the target month's length. */
export function addMonths(date: Date, months: number): Date {
  const targetFirst = new Date(date.getFullYear(), date.getMonth() + months, 1, 0, 0, 0, 0);
  const maxDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(date.getDate(), maxDay);
  return new Date(targetFirst.getFullYear(), targetFirst.getMonth(), clampedDay, 0, 0, 0, 0);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Returns Monday-first weekday index: 0 = Monday ... 6 = Sunday. */
export function getMondayWeekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** Returns Monday 00:00 of the week containing `date`. */
export function getWeekStart(date: Date): Date {
  const offset = getMondayWeekdayIndex(date);
  return addDays(date, -offset);
}

/** Returns Monday..Sunday range and 7 day Dates for the week containing `date`. */
export function getWeekRange(date: Date): WeekRange {
  const start = getWeekStart(date);
  const days = Array.from({ length: 7 }, (_, idx) => addDays(start, idx));
  const end = days[6];
  return { start, end, days };
}

/**
 * Generates a 6x7 (42-cell) Monday-first calendar month grid for (year, monthIndex).
 * `monthIndex` is 0-based (0 = January, 11 = December).
 */
export function getMonthGrid(
  year: number,
  monthIndex: number,
  today: Date = new Date()
): MonthGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const startOffset = getMondayWeekdayIndex(firstOfMonth);
  const gridStart = addDays(firstOfMonth, -startOffset);
  const todayKey = formatDateKey(today);

  const cells: MonthGridCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const cellDate = addDays(gridStart, i);
    const dateKey = formatDateKey(cellDate);
    const weekdayIdx = getMondayWeekdayIndex(cellDate);
    cells.push({
      date: cellDate,
      dateKey,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
      isToday: dateKey === todayKey,
      isWeekend: weekdayIdx >= 5,
    });
  }
  return cells;
}

/** Converts "HH:mm" into minutes since 00:00. */
export function timeToMinutes(timeStr: string): number {
  const [hoursStr, minsStr] = timeStr.split(':');
  const hours = Number(hoursStr);
  const mins = Number(minsStr);
  if (Number.isNaN(hours) || Number.isNaN(mins)) return 0;
  return Math.max(0, Math.min(24 * 60, hours * 60 + mins));
}

export function formatCalendarHeading(anchorDate: Date, mode: CalendarViewMode): string {
  if (mode === 'month') {
    return `${MONTH_NAMES_RU[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
  }
  if (mode === 'week') {
    const { start, end } = getWeekRange(anchorDate);
    if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
      return `${start.getDate()}–${end.getDate()} ${MONTH_GENITIVE_RU[end.getMonth()]} ${end.getFullYear()}`;
    }
    if (start.getFullYear() === end.getFullYear()) {
      return `${start.getDate()} ${MONTH_SHORT_RU[start.getMonth()]} — ${end.getDate()} ${MONTH_SHORT_RU[end.getMonth()]} ${end.getFullYear()}`;
    }
    return `${start.getDate()} ${MONTH_SHORT_RU[start.getMonth()]} ${start.getFullYear()} — ${end.getDate()} ${MONTH_SHORT_RU[end.getMonth()]} ${end.getFullYear()}`;
  }
  const weekday = WEEKDAY_FULL_RU[getMondayWeekdayIndex(anchorDate)];
  return `${anchorDate.getDate()} ${MONTH_GENITIVE_RU[anchorDate.getMonth()]} ${anchorDate.getFullYear()}, ${weekday}`;
}

export function formatShortRussianDate(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  return `${parsed.getDate()} ${MONTH_GENITIVE_RU[parsed.getMonth()]}`;
}

/**
 * Merges calendar events and tasks that have a `dueDate` into a dateKey -> sorted items map.
 * Events are sorted by `startTime`, task deadlines by `dueTime` (or 23:59 when untimed).
 */
export function mergeCalendarItems(
  events: CalendarEvent[],
  tasks: TaskItem[],
  options: MergeCalendarOptions = {}
): Map<string, CalendarAgendaItem[]> {
  const { subjectId = 'all', eventKind = 'all', includeTasks = true } = options;
  const grouped = new Map<string, CalendarAgendaItem[]>();

  const pushItem = (dateKey: string, item: CalendarAgendaItem) => {
    const existing = grouped.get(dateKey);
    if (existing) {
      existing.push(item);
    } else {
      grouped.set(dateKey, [item]);
    }
  };

  for (const evt of events) {
    if (subjectId !== 'all' && evt.subjectId !== subjectId) continue;
    if (eventKind !== 'all' && evt.kind !== eventKind) continue;

    pushItem(evt.date, {
      itemType: 'event',
      id: evt.id,
      eventId: evt.id,
      title: evt.title,
      date: evt.date,
      startTime: evt.startTime,
      endTime: evt.endTime,
      eventKind: evt.kind,
      subjectId: evt.subjectId,
      location: evt.location,
      notes: evt.notes,
      sortMinutes: timeToMinutes(evt.startTime),
      event: evt,
    });
  }

  const shouldIncludeTasks = includeTasks && eventKind === 'all';
  if (shouldIncludeTasks) {
    for (const task of tasks) {
      if (!task.dueDate) continue;
      if (subjectId !== 'all' && task.subjectId !== subjectId) continue;

      const hasExplicitTime = Boolean(task.dueTime && task.dueTime.trim().length > 0);
      const displayTime = hasExplicitTime ? task.dueTime! : 'Дедлайн';

      pushItem(task.dueDate, {
        itemType: 'task-deadline',
        id: `task-deadline-${task.id}`,
        taskId: task.id,
        title: task.title,
        date: task.dueDate,
        time: displayTime,
        hasExplicitTime,
        subjectId: task.subjectId,
        priority: task.priority,
        status: task.status,
        sortMinutes: hasExplicitTime ? timeToMinutes(task.dueTime!) : 23 * 60 + 59,
        task,
      });
    }
  }

  for (const [dateKey, list] of grouped.entries()) {
    list.sort((a, b) => {
      if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
      if (a.itemType !== b.itemType) return a.itemType === 'event' ? -1 : 1;
      return a.title.localeCompare(b.title, 'ru');
    });
    grouped.set(dateKey, list);
  }

  return grouped;
}

export function getItemsForDate(
  grouped: Map<string, CalendarAgendaItem[]>,
  dateKey: string
): CalendarAgendaItem[] {
  return grouped.get(dateKey) ?? [];
}

/**
 * Computes side-by-side column positioning for overlapping events in Day/Week timelines.
 */
export function layoutDayTimedEvents(
  items: CalendarEventItem[],
  startHour: number,
  endHour: number,
  hourHeightPx: number
): PositionedEventItem[] {
  if (items.length === 0) return [];

  const minWindowMins = startHour * 60;
  const maxWindowMins = endHour * 60;

  const normalized = items
    .map((item) => {
      const startMin = Math.max(minWindowMins, timeToMinutes(item.startTime));
      const rawEnd = timeToMinutes(item.endTime);
      const endMin = Math.min(maxWindowMins, Math.max(startMin + 30, rawEnd));
      return { item, startMin, endMin };
    })
    .filter((entry) => entry.endMin > minWindowMins && entry.startMin < maxWindowMins)
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  if (normalized.length === 0) return [];

  // Partition into overlap clusters
  const clusters: Array<typeof normalized> = [];
  let currentCluster: typeof normalized = [];
  let clusterEnd = -1;

  for (const entry of normalized) {
    if (currentCluster.length === 0 || entry.startMin < clusterEnd) {
      currentCluster.push(entry);
      clusterEnd = Math.max(clusterEnd, entry.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [entry];
      clusterEnd = entry.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const results: PositionedEventItem[] = [];

  for (const cluster of clusters) {
    const columnEndTimes: number[] = [];
    const assigned: Array<{ entry: (typeof normalized)[number]; col: number }> = [];

    for (const entry of cluster) {
      let assignedCol = -1;
      for (let c = 0; c < columnEndTimes.length; c += 1) {
        if (columnEndTimes[c] <= entry.startMin) {
          assignedCol = c;
          columnEndTimes[c] = entry.endMin;
          break;
        }
      }
      if (assignedCol === -1) {
        assignedCol = columnEndTimes.length;
        columnEndTimes.push(entry.endMin);
      }
      assigned.push({ entry, col: assignedCol });
    }

    const totalColumns = columnEndTimes.length;
    for (const { entry, col } of assigned) {
      const topPx = ((entry.startMin - minWindowMins) / 60) * hourHeightPx;
      const heightPx = Math.max(26, ((entry.endMin - entry.startMin) / 60) * hourHeightPx);
      results.push({
        item: entry.item,
        topPx,
        heightPx,
        column: col,
        totalColumns,
      });
    }
  }

  return results;
}
