import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowRight,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  CheckSquare,
  Clock,
  FileText,
  Layers,
  LayoutGrid,
  MapPin,
  PenTool,
  Pin,
  Play,
  Plus,
  Sparkles,
  Timer,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassModal, SubjectPill } from '../../components/GlassUI';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { BoardBackground, CalendarEventKind, NoteTemplate, TaskItem, TaskPriority } from '../../types/domain';

function formatLocalYMD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTomorrowYMD(now: Date): string {
  const copy = new Date(now);
  copy.setDate(copy.getDate() + 1);
  return formatLocalYMD(copy);
}

function formatRussianHeaderDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatShortRussianDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date);
}

function getRelativeDayLabel(ymd: string, todayYmd: string, tomorrowYmd: string): string {
  if (ymd < todayYmd) return 'Просрочено';
  if (ymd === todayYmd) return 'Сегодня';
  if (ymd === tomorrowYmd) return 'Завтра';
  return formatShortRussianDate(ymd);
}

function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Доброе утро';
  if (hour >= 12 && hour < 18) return 'Добрый день';
  if (hour >= 18 && hour < 23) return 'Добрый вечер';
  return 'Доброй ночи';
}

const EVENT_KIND_META: Record<CalendarEventKind, { label: string; bg: string; color: string }> = {
  class: { label: 'Занятие', bg: 'var(--semantic-info-soft)', color: 'var(--semantic-info)' },
  study: { label: 'Учёба', bg: 'var(--accent-soft)', color: 'var(--accent-primary)' },
  exam: { label: 'Экзамен', bg: 'var(--semantic-danger-soft)', color: 'var(--semantic-danger)' },
  personal: { label: 'Личное', bg: 'var(--semantic-success-soft)', color: 'var(--semantic-success)' },
};

const PRIORITY_META: Record<TaskPriority, { label: string; rank: number; bg: string; color: string }> = {
  high: { label: 'Важно', rank: 0, bg: 'var(--semantic-danger-soft)', color: 'var(--semantic-danger)' },
  medium: { label: 'Средний', rank: 1, bg: 'var(--semantic-warning-soft)', color: 'var(--semantic-warning)' },
  low: { label: 'Низкий', rank: 2, bg: 'var(--glass-surface-subtle)', color: 'var(--ink-secondary)' },
};

const BOARD_BG_LABELS: Record<BoardBackground, string> = {
  blank: 'Чистый лист',
  dots: 'Точки',
  grid: 'Клетка',
  ruled: 'Линейка',
  isometric: 'Изометрия',
  cornell: 'Корнелл',
};

const BOARD_BG_OPTIONS: BoardBackground[] = ['dots', 'grid', 'ruled', 'blank', 'isometric', 'cornell'];

const NOTE_TEMPLATE_LABELS: Record<NoteTemplate, string> = {
  free: 'Заметка',
  cornell: 'Корнелл',
  formula: 'Формулы',
};

interface UpcomingEntry {
  id: string;
  entryType: 'event' | 'task';
  title: string;
  date: string;
  sortTime: string;
  timeLabel: string;
  subjectId?: string;
  location?: string;
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  overdue: boolean;
}

export const DashboardView: React.FC = () => {
  const { state, setActiveTab, setActiveBoard, createBoard, updateTask } = useWorkspace();
  const rootRef = useRef<HTMLDivElement>(null);
  const [recentlyToggledIds, setRecentlyToggledIds] = useState<string[]>([]);

  // Quick New Board Modal state
  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newBoardBg, setNewBoardBg] = useState<BoardBackground>('dots');
  const [newBoardSubjectId, setNewBoardSubjectId] = useState('');

  const now = useMemo(() => new Date(), []);
  const todayYmd = useMemo(() => formatLocalYMD(now), [now]);
  const tomorrowYmd = useMemo(() => getTomorrowYMD(now), [now]);
  const headerDateText = useMemo(() => formatRussianHeaderDate(now), [now]);
  const greetingText = useMemo(() => getGreeting(now), [now]);

  // Staggered GSAP entrance (0.08s stagger) respecting prefers-reduced-motion
  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const items = container.querySelectorAll('.dashboard-bento-item');
    if (items.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        {
          opacity: 0,
          y: 20,
          scale: 0.965,
          rotateX: 4,
          transformPerspective: 1000,
        },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          rotateX: 0,
          duration: 0.48,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      );
    }, container);

    return () => ctx.revert();
  }, []);

  const subjectById = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const openTasks = state.tasks.filter((t) => t.status !== 'done');
    const tasksToday = openTasks.filter((t) => t.dueDate && t.dueDate <= todayYmd).length;

    const nowMs = Date.now();
    const dueCards = state.cards.filter((c) => {
      const due = new Date(c.dueAt).getTime();
      return Number.isNaN(due) || due <= nowMs;
    }).length;

    const todaySessions = state.focusSessions.filter(
      (s) => formatLocalYMD(new Date(s.completedAt)) === todayYmd
    );
    const focusMinutesToday = todaySessions.reduce((sum, s) => sum + s.durationMinutes, 0);

    const totalWeeklyGoal = state.subjects.reduce((sum, s) => sum + s.goalHoursPerWeek, 0);

    return {
      tasksToday,
      openTasksCount: openTasks.length,
      dueCards,
      totalCardsCount: state.cards.length,
      decksCount: state.decks.length,
      focusMinutesToday,
      focusSessionsTodayCount: todaySessions.length,
      subjectsCount: state.subjects.length,
      totalWeeklyGoal,
    };
  }, [state.tasks, state.cards, state.decks.length, state.focusSessions, state.subjects, todayYmd]);

  const isWorkspaceEmpty =
    state.subjects.length === 0 &&
    state.tasks.length === 0 &&
    state.events.length === 0 &&
    state.notes.length === 0 &&
    state.decks.length === 0 &&
    state.focusSessions.length === 0;

  // Combined upcoming events + due tasks
  const upcomingItems = useMemo<UpcomingEntry[]>(() => {
    const eventEntries: UpcomingEntry[] = state.events
      .filter((ev) => ev.date >= todayYmd)
      .map((ev) => {
        const meta = EVENT_KIND_META[ev.kind];
        return {
          id: ev.id,
          entryType: 'event',
          title: ev.title,
          date: ev.date,
          sortTime: ev.startTime || '00:00',
          timeLabel: ev.endTime ? `${ev.startTime}–${ev.endTime}` : ev.startTime,
          subjectId: ev.subjectId,
          location: ev.location,
          badgeLabel: meta.label,
          badgeBg: meta.bg,
          badgeColor: meta.color,
          overdue: false,
        };
      });

    const taskEntries: UpcomingEntry[] = state.tasks
      .filter((t) => t.status !== 'done' && Boolean(t.dueDate))
      .map((t) => {
        const dueDate = t.dueDate as string;
        const overdue = dueDate < todayYmd;
        return {
          id: `task-deadline-${t.id}`,
          entryType: 'task',
          title: t.title,
          date: dueDate,
          sortTime: t.dueTime || '23:59',
          timeLabel: t.dueTime ? `до ${t.dueTime}` : 'Весь день',
          subjectId: t.subjectId,
          badgeLabel: overdue ? 'Просрочено' : 'Дедлайн',
          badgeBg: overdue ? 'var(--semantic-danger-soft)' : 'var(--semantic-warning-soft)',
          badgeColor: overdue ? 'var(--semantic-danger)' : 'var(--semantic-warning)',
          overdue,
        };
      });

    return [...eventEntries, ...taskEntries]
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.sortTime.localeCompare(b.sortTime);
      })
      .slice(0, 6);
  }, [state.events, state.tasks, todayYmd]);

  // Urgent tasks (open tasks sorted by priority & due date + tasks toggled in this view)
  const urgentTasks = useMemo(() => {
    const toggledSet = new Set(recentlyToggledIds);
    return state.tasks
      .filter((t) => t.status !== 'done' || toggledSet.has(t.id))
      .sort((a, b) => {
        const aDone = a.status === 'done' ? 1 : 0;
        const bDone = b.status === 'done' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;

        const pDiff = PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank;
        if (pDiff !== 0) return pDiff;

        const aDate = a.dueDate ?? '9999-12-31';
        const bDate = b.dueDate ?? '9999-12-31';
        return aDate.localeCompare(bDate);
      })
      .slice(0, 6);
  }, [state.tasks, recentlyToggledIds]);

  const allBoards = useMemo(
    () => [...state.boards].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [state.boards]
  );

  const quickNotes = useMemo(
    () =>
      [...state.notes]
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.updatedAt.localeCompare(a.updatedAt);
        })
        .slice(0, 4),
    [state.notes]
  );

  const handleToggleTaskDone = (task: TaskItem) => {
    setRecentlyToggledIds((prev) => (prev.includes(task.id) ? prev : [...prev, task.id]));
    updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
  };

  const handleOpenBoard = (boardId: string) => {
    setActiveBoard(boardId);
    setActiveTab('board');
  };

  const handleCreateBoard = (e: React.FormEvent, openImmediately = false) => {
    e.preventDefault();
    const title = newBoardTitle.trim();
    if (!title) return;
    const created = createBoard(title, newBoardBg, newBoardSubjectId || undefined);
    setNewBoardTitle('');
    setNewBoardBg('dots');
    setNewBoardSubjectId('');
    setNewBoardOpen(false);
    if (openImmediately) {
      setActiveBoard(created.id);
      setActiveTab('board');
    }
  };

  const handleOpenNote = (noteId: string) => {
    try {
      sessionStorage.setItem('atelier-active-note-id', noteId);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setActiveTab('notes');
  };

  return (
    <div ref={rootRef} data-testid="dashboard-view" className="perspective-1200 space-y-4 pb-6">
      {/* Editorial Liquid Glass Header */}
      <GlassCard elevated refract specular className="dashboard-bento-item p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                <Sparkles className="w-3 h-3" />
                Обзор дня
              </span>
              <span>·</span>
              <span>{headerDateText}</span>
            </div>

            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight leading-snug" style={{ color: 'var(--ink-primary)' }}>
              {greetingText}, пора сфокусироваться на главном
            </h1>

            <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              {isWorkspaceEmpty ? (
                'Чистое пространство готово к работе. Добавьте предметы, создайте доску для схем или запустите фокус-сессию.'
              ) : kpis.tasksToday === 0 && kpis.dueCards === 0 ? (
                'На сегодня срочных задач и карточек к повторению нет — отличное время для конспектов, доски или глубокого фокуса.'
              ) : (
                <>
                  Сегодня запланировано{' '}
                  <span className="tabular-nums font-medium" style={{ color: 'var(--ink-primary)' }}>
                    {kpis.tasksToday}
                  </span>{' '}
                  задач на день и{' '}
                  <span className="tabular-nums font-medium" style={{ color: 'var(--ink-primary)' }}>
                    {kpis.dueCards}
                  </span>{' '}
                  карточек к повторению. Спокойный ритм поможет закрыть всё без спешки.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <GlassButton
              type="button"
              variant="primary"
              size="lg"
              data-testid="dashboard-cta-focus"
              onClick={() => setActiveTab('focus')}
            >
              <Play className="w-4 h-4" />
              Запустить фокус
            </GlassButton>
            <GlassButton
              type="button"
              variant="subtle"
              size="lg"
              data-testid="dashboard-cta-board"
              onClick={() => setActiveTab('board')}
            >
              <PenTool className="w-4 h-4" />
              Открыть доску
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      {/* 4 Crisp KPI Metric Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <GlassCard
          interactive
          onClick={() => setActiveTab('tracker')}
          className="dashboard-bento-item p-5 flex items-start justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              Задачи на сегодня
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {kpis.tasksToday}
            </div>
            <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {kpis.openTasksCount > 0 ? `Всего активных: ${kpis.openTasksCount}` : 'Нет активных задач'}
            </div>
          </div>
          <div
            className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
            }}
          >
            <CheckSquare className="w-5 h-5" />
          </div>
        </GlassCard>

        <GlassCard
          interactive
          onClick={() => setActiveTab('anki')}
          className="dashboard-bento-item p-5 flex items-start justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              Карточек к повторению
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {kpis.dueCards}
            </div>
            <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {kpis.decksCount === 0
                ? 'Создайте первую колоду'
                : `Всего в колодах: ${kpis.totalCardsCount}`}
            </div>
          </div>
          <div
            className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--semantic-info-soft)',
              color: 'var(--semantic-info)',
            }}
          >
            <Layers className="w-5 h-5" />
          </div>
        </GlassCard>

        <GlassCard
          interactive
          onClick={() => setActiveTab('focus')}
          className="dashboard-bento-item p-5 flex items-start justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              Фокус сегодня
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {kpis.focusMinutesToday} мин
            </div>
            <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              Сессий сегодня: {kpis.focusSessionsTodayCount}
            </div>
          </div>
          <div
            className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--semantic-success-soft)',
              color: 'var(--semantic-success)',
            }}
          >
            <Timer className="w-5 h-5" />
          </div>
        </GlassCard>

        <GlassCard
          interactive
          onClick={() => setActiveTab('tracker')}
          className="dashboard-bento-item p-5 flex items-start justify-between gap-3"
        >
          <div className="space-y-1.5">
            <div className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
              Активные предметы
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {kpis.subjectsCount}
            </div>
            <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {kpis.subjectsCount === 0
                ? 'Добавьте первый предмет'
                : `Недельная цель: ${kpis.totalWeeklyGoal} ч`}
            </div>
          </div>
          <div
            className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--semantic-warning-soft)',
              color: 'var(--semantic-warning)',
            }}
          >
            <BookOpen className="w-5 h-5" />
          </div>
        </GlassCard>
      </div>

      {/* Main Bento Grid: Upcoming Events + Urgent Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Upcoming Events & Deadlines */}
        <GlassCard className="dashboard-bento-item lg:col-span-7 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-[11px] flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                <CalendarIcon className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Ближайшие события</h2>
                <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Занятия, учебные блоки и дедлайны задач
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className="inline-flex items-center gap-1 text-xs font-medium hover:opacity-80 transition-opacity cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <span>Календарь</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingItems.length === 0 ? (
            <div
              className="flex-1 flex flex-col items-center justify-center text-center py-9 px-4 rounded-[18px] space-y-3"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px dashed var(--glass-border-strong)',
              }}
            >
              <div
                className="w-10 h-10 rounded-[14px] flex items-center justify-center"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
              >
                <CalendarIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium" style={{ color: 'var(--ink-primary)' }}>
                  Пока нет событий и дедлайнов
                </p>
                <p className="text-xs max-w-sm" style={{ color: 'var(--ink-secondary)' }}>
                  Добавляйте пары, экзамены и учебные блоки в календаре — ближайшие появятся здесь.
                </p>
              </div>
              <GlassButton type="button" variant="subtle" size="sm" onClick={() => setActiveTab('calendar')}>
                <Plus className="w-3.5 h-3.5" />
                Открыть календарь
              </GlassButton>
            </div>
          ) : (
            <div className="space-y-2.5">
              {upcomingItems.map((item) => {
                const subject = item.subjectId ? subjectById.get(item.subjectId) : undefined;
                const dayLabel = getRelativeDayLabel(item.date, todayYmd, tomorrowYmd);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab('calendar')}
                    className="w-full text-left p-3.5 rounded-[16px] glass-specular-rim glass-interactive transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-24 shrink-0 space-y-0.5">
                        <div
                          className="text-[11px] font-semibold"
                          style={{
                            color: item.overdue
                              ? 'var(--semantic-danger)'
                              : item.date === todayYmd
                                ? 'var(--accent-primary)'
                                : 'var(--ink-secondary)',
                          }}
                        >
                          {dayLabel}
                        </div>
                        <div className="text-xs tabular-nums flex items-center gap-1" style={{ color: 'var(--ink-muted)' }}>
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{item.timeLabel}</span>
                        </div>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-medium truncate" style={{ color: 'var(--ink-primary)' }}>
                          {item.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: item.badgeBg,
                              color: item.badgeColor,
                            }}
                          >
                            {item.badgeLabel}
                          </span>
                          {subject && (
                            <SubjectPill
                              name={subject.name}
                              shortCode={subject.shortCode}
                              color={subject.color}
                            />
                          )}
                          {item.location && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px]"
                              style={{ color: 'var(--ink-muted)' }}
                            >
                              <MapPin className="w-3 h-3" />
                              {item.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </GlassCard>

        {/* Urgent Tasks with Quick Done Toggle */}
        <GlassCard className="dashboard-bento-item lg:col-span-5 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-[11px] flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--semantic-warning-soft)',
                  color: 'var(--semantic-warning)',
                }}
              >
                <CheckSquare className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Срочные задачи</h2>
                <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Отмечайте выполнение прямо отсюда
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('tracker')}
              className="inline-flex items-center gap-1 text-xs font-medium hover:opacity-80 transition-opacity cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <span>Все задачи</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {urgentTasks.length === 0 ? (
            <div
              className="flex-1 flex flex-col items-center justify-center text-center py-9 px-4 rounded-[18px] space-y-3"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px dashed var(--glass-border-strong)',
              }}
            >
              <div
                className="w-10 h-10 rounded-[14px] flex items-center justify-center"
                style={{
                  backgroundColor:
                    state.tasks.length === 0 ? 'var(--semantic-warning-soft)' : 'var(--semantic-success-soft)',
                  color: state.tasks.length === 0 ? 'var(--semantic-warning)' : 'var(--semantic-success)',
                }}
              >
                <CheckSquare className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p
                  className="text-sm font-medium"
                  style={{ color: state.tasks.length === 0 ? 'var(--ink-primary)' : 'var(--semantic-success)' }}
                >
                  {state.tasks.length === 0 ? 'Задач пока нет' : 'Все срочные задачи выполнены'}
                </p>
                <p className="text-xs max-w-xs" style={{ color: 'var(--ink-secondary)' }}>
                  {state.tasks.length === 0
                    ? 'Создавайте задачи по предметам в трекере и отслеживайте прогресс.'
                    : 'Откройте трекер, чтобы запланировать следующие шаги.'}
                </p>
              </div>
              <GlassButton type="button" variant="subtle" size="sm" onClick={() => setActiveTab('tracker')}>
                <Plus className="w-3.5 h-3.5" />
                {state.tasks.length === 0 ? 'Создать задачу' : 'Открыть трекер'}
              </GlassButton>
            </div>
          ) : (
            <div className="space-y-2.5">
              {urgentTasks.map((task) => {
                const isDone = task.status === 'done';
                const subject = subjectById.get(task.subjectId);
                const priority = PRIORITY_META[task.priority];
                const doneSubtasks = task.subtasks.filter((s) => s.done).length;

                return (
                  <div
                    key={task.id}
                    className="p-3.5 rounded-[16px] glass-specular-rim flex items-start gap-3 transition-all"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                      opacity: isDone ? 0.72 : 1,
                    }}
                  >
                    <button
                      type="button"
                      aria-label={
                        isDone
                          ? `Вернуть задачу «${task.title}» в работу`
                          : `Отметить задачу «${task.title}» выполненной`
                      }
                      aria-pressed={isDone}
                      onClick={() => handleToggleTaskDone(task)}
                      className="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer"
                      style={
                        isDone
                          ? {
                              backgroundColor: 'var(--semantic-success)',
                              color: 'var(--accent-primary-ink)',
                              border: '1px solid transparent',
                            }
                          : {
                              backgroundColor: 'var(--glass-surface-strong)',
                              color: 'transparent',
                              border: '1.5px solid var(--glass-border-strong)',
                            }
                      }
                    >
                      <Check className="w-3 h-3" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div
                        className={`text-sm font-medium leading-snug ${isDone ? 'line-through' : ''}`}
                        style={{ color: isDone ? 'var(--ink-muted)' : 'var(--ink-primary)' }}
                      >
                        {task.title}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: priority.bg,
                            color: priority.color,
                          }}
                        >
                          {priority.label}
                        </span>
                        {subject && (
                          <SubjectPill
                            name={subject.name}
                            shortCode={subject.shortCode}
                            color={subject.color}
                          />
                        )}
                        {task.dueDate && (
                          <span
                            className="text-[11px] tabular-nums"
                            style={{
                              color:
                                !isDone && task.dueDate < todayYmd
                                  ? 'var(--semantic-danger)'
                                  : 'var(--ink-muted)',
                            }}
                          >
                            {getRelativeDayLabel(task.dueDate, todayYmd, tomorrowYmd)}
                            {task.dueTime ? `, ${task.dueTime}` : ''}
                          </span>
                        )}
                        {task.subtasks.length > 0 && (
                          <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                            · {doneSubtasks}/{task.subtasks.length}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Bottom Bento Row: Dedicated "Мои доски" Card + Quick Access Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Dedicated "Мои доски" Card showing ALL saved boards */}
        <GlassCard
          data-testid="dashboard-boards-card"
          className="dashboard-bento-item lg:col-span-7 p-5 flex flex-col space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-[11px] flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight">Мои доски</h2>
                  <span
                    className="text-[11px] tabular-nums font-medium px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {allBoards.length}
                  </span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Все сохранённые полотна — откройте нужное или создайте новое
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                data-testid="dashboard-new-board-btn"
                onClick={() => setNewBoardOpen(true)}
              >
                <Plus className="w-3.5 h-3.5" />
                Новая доска
              </GlassButton>
            </div>
          </div>

          {allBoards.length === 0 ? (
            <div
              className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-[18px] space-y-3"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px dashed var(--glass-border-strong)',
              }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Сохранённых досок пока нет
              </p>
              <GlassButton type="button" variant="primary" size="sm" onClick={() => setNewBoardOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Создать доску
              </GlassButton>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {allBoards.map((board) => {
                const subject = board.subjectId ? subjectById.get(board.subjectId) : undefined;
                const isActive = board.id === state.activeBoardId;
                return (
                  <button
                    key={board.id}
                    type="button"
                    data-testid={`dashboard-board-${board.id}`}
                    onClick={() => handleOpenBoard(board.id)}
                    className="p-4 rounded-[18px] text-left glass-specular-rim glass-interactive transition-all flex flex-col justify-between gap-3 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: `1px solid ${isActive ? 'var(--accent-primary)' : 'var(--glass-border)'}`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                            {board.title}
                          </span>
                          {isActive && (
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-primary)',
                              }}
                            >
                              Активная
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                          {BOARD_BG_LABELS[board.background]} ·{' '}
                          {board.elements.length === 0
                            ? 'Пустое полотно'
                            : `${board.elements.length} элем.`}
                        </div>
                      </div>
                      <PenTool className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    </div>

                    {subject && (
                      <div>
                        <SubjectPill
                          name={subject.name}
                          shortCode={subject.shortCode}
                          color={subject.color}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </GlassCard>

        {/* Pinned & Recent Notes */}
        <GlassCard className="dashboard-bento-item lg:col-span-5 p-5 flex flex-col space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-[11px] flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--semantic-info-soft)',
                  color: 'var(--semantic-info)',
                }}
              >
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Конспекты</h2>
                <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  Закреплённые и недавние записи
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className="inline-flex items-center gap-1 text-xs font-medium hover:opacity-80 transition-opacity cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <span>Все конспекты</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {quickNotes.length === 0 ? (
            <div
              className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-[18px] space-y-3"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px dashed var(--glass-border-strong)',
              }}
            >
              <div
                className="w-10 h-10 rounded-[14px] flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--semantic-info-soft)',
                  color: 'var(--semantic-info)',
                }}
              >
                <FileText className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium" style={{ color: 'var(--ink-primary)' }}>
                  Конспектов пока нет
                </p>
                <p className="text-xs max-w-xs" style={{ color: 'var(--ink-secondary)' }}>
                  Ведите записи в Markdown, шаблоне Корнелла или формате формул.
                </p>
              </div>
              <GlassButton type="button" variant="subtle" size="sm" onClick={() => setActiveTab('notes')}>
                <Plus className="w-3.5 h-3.5" />
                Создать конспект
              </GlassButton>
            </div>
          ) : (
            <div className="space-y-2.5">
              {quickNotes.map((note) => {
                const subject = note.subjectId ? subjectById.get(note.subjectId) : undefined;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => handleOpenNote(note.id)}
                    className="w-full p-4 rounded-[18px] text-left glass-specular-rim glass-interactive transition-all flex flex-col justify-between gap-2.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold line-clamp-1" style={{ color: 'var(--ink-primary)' }}>
                          {note.title}
                        </div>
                        {note.pinned ? (
                          <Pin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                        ) : (
                          <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--ink-muted)' }} />
                        )}
                      </div>
                      <p className="text-xs line-clamp-2" style={{ color: 'var(--ink-secondary)' }}>
                        {note.summary || note.content.replace(/[#>*`]/g, '').trim()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: 'var(--glass-surface-strong)',
                          color: 'var(--ink-secondary)',
                        }}
                      >
                        {NOTE_TEMPLATE_LABELS[note.template]}
                      </span>
                      {subject && (
                        <SubjectPill
                          name={subject.name}
                          shortCode={subject.shortCode}
                          color={subject.color}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      {/* Modal: Create New Board right from Dashboard */}
      <GlassModal
        open={newBoardOpen}
        onClose={() => setNewBoardOpen(false)}
        title="Новая учебная доска"
        subtitle="Выберите название, разметку полотна и предмет"
      >
        <form onSubmit={(e) => handleCreateBoard(e, false)} className="space-y-4">
          <div>
            <label htmlFor="dashboard-board-title" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Название доски
            </label>
            <input
              id="dashboard-board-title"
              type="text"
              required
              value={newBoardTitle}
              onChange={(e) => setNewBoardTitle(e.target.value)}
              placeholder="Например: Стереометрия — сечения"
              className="glass-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Разметка полотна
            </label>
            <div className="grid grid-cols-3 gap-2">
              {BOARD_BG_OPTIONS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setNewBoardBg(bg)}
                  className="px-3 py-2 rounded-[12px] text-xs font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor:
                      newBoardBg === bg ? 'var(--accent-soft)' : 'var(--glass-surface-subtle)',
                    color: newBoardBg === bg ? 'var(--accent-primary)' : 'var(--ink-secondary)',
                    border: `1px solid ${newBoardBg === bg ? 'var(--accent-primary)' : 'var(--glass-border)'}`,
                  }}
                >
                  {BOARD_BG_LABELS[bg]}
                </button>
              ))}
            </div>
          </div>

          {state.subjects.length > 0 && (
            <div>
              <label htmlFor="dashboard-board-subject" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Предмет (необязательно)
              </label>
              <select
                id="dashboard-board-subject"
                value={newBoardSubjectId}
                onChange={(e) => setNewBoardSubjectId(e.target.value)}
                className="glass-input w-full px-3 py-2 text-sm"
              >
                <option value="">Без привязки к предмету</option>
                {state.subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.shortCode} · {subject.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setNewBoardOpen(false)}>
              Отмена
            </GlassButton>
            <GlassButton type="submit" variant="subtle">
              Создать
            </GlassButton>
            <GlassButton
              type="button"
              variant="primary"
              disabled={!newBoardTitle.trim()}
              onClick={(e) => handleCreateBoard(e, true)}
            >
              Создать и открыть
            </GlassButton>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};
