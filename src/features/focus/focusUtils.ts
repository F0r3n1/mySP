import type { AppSettings, FocusMode, FocusSession } from '../../types/domain';

export const DEEP_TARGET_MINUTES = 50;

export const FOCUS_MODE_META: Record<
  FocusMode,
  {
    label: string;
    shortLabel: string;
    description: string;
    isCountUp: boolean;
  }
> = {
  pomodoro: {
    label: 'Помодоро',
    shortLabel: 'Помодоро',
    description: 'Сфокусированный интервал с таймером завершения',
    isCountUp: false,
  },
  deep: {
    label: 'Глубокий фокус',
    shortLabel: 'Глубокий',
    description: 'Секундомер для погружения без прерываний',
    isCountUp: true,
  },
  short_break: {
    label: 'Короткий перерыв',
    shortLabel: 'Пауза',
    description: 'Быстрый отдых для глаз и перезагрузки',
    isCountUp: false,
  },
  long_break: {
    label: 'Длинный перерыв',
    shortLabel: 'Отдых',
    description: 'Восстановление после нескольких циклов фокуса',
    isCountUp: false,
  },
};

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function getModeDurationSeconds(mode: FocusMode, settings: AppSettings): number {
  switch (mode) {
    case 'pomodoro':
      return Math.max(1, settings.pomodoroMinutes) * 60;
    case 'short_break':
      return Math.max(1, settings.shortBreakMinutes) * 60;
    case 'long_break':
      return Math.max(1, settings.longBreakMinutes) * 60;
    case 'deep':
      return 0;
  }
}

export function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isStudyFocusMode(mode: FocusMode): boolean {
  return mode === 'pomodoro' || mode === 'deep';
}

export interface TodayFocusSummary {
  todayMinutes: number;
  todaySessionsCount: number;
  totalMinutes: number;
  totalSessionsCount: number;
}

export function getFocusSummary(
  sessions: FocusSession[],
  now: Date = new Date()
): TodayFocusSummary {
  const todayKey = toLocalDateKey(now);
  let todayMinutes = 0;
  let todaySessionsCount = 0;
  let totalMinutes = 0;
  let totalSessionsCount = 0;

  for (const session of sessions) {
    if (!isStudyFocusMode(session.mode)) continue;
    totalMinutes += session.durationMinutes;
    totalSessionsCount += 1;

    if (toLocalDateKey(session.completedAt) === todayKey) {
      todayMinutes += session.durationMinutes;
      todaySessionsCount += 1;
    }
  }

  return {
    todayMinutes,
    todaySessionsCount,
    totalMinutes,
    totalSessionsCount,
  };
}

export interface SevenDayFocusDatum {
  dateKey: string;
  weekdayLabel: string;
  dayNumber: string;
  minutes: number;
  sessionsCount: number;
  isToday: boolean;
}

const WEEKDAY_SHORT_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] as const;

export function buildSevenDayFocusSeries(
  sessions: FocusSession[],
  now: Date = new Date()
): SevenDayFocusDatum[] {
  const byDay = new Map<string, { minutes: number; count: number }>();

  for (const session of sessions) {
    if (!isStudyFocusMode(session.mode)) continue;
    const key = toLocalDateKey(session.completedAt);
    if (!key) continue;
    const prev = byDay.get(key) ?? { minutes: 0, count: 0 };
    byDay.set(key, {
      minutes: prev.minutes + session.durationMinutes,
      count: prev.count + 1,
    });
  }

  const todayKey = toLocalDateKey(now);
  const series: SevenDayFocusDatum[] = [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const key = toLocalDateKey(d);
    const stat = byDay.get(key);

    series.push({
      dateKey: key,
      weekdayLabel: WEEKDAY_SHORT_RU[d.getDay()],
      dayNumber: String(d.getDate()),
      minutes: stat?.minutes ?? 0,
      sessionsCount: stat?.count ?? 0,
      isToday: key === todayKey,
    });
  }

  return series;
}
