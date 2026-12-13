import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  ExternalLink,
  Flag,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassModal, SubjectPill } from '../../components/GlassUI';
import { useWorkspace } from '../../context/WorkspaceContext';
import type {
  CalendarEvent,
  CalendarEventKind,
  Subject,
  TaskItem,
  TaskPriority,
} from '../../types/domain';
import {
  EVENT_KIND_META,
  WEEKDAY_SHORT_RU,
  addDays,
  addMonths,
  formatCalendarHeading,
  formatDateKey,
  formatShortRussianDate,
  getItemsForDate,
  getMonthGrid,
  getWeekRange,
  isSameDay,
  layoutDayTimedEvents,
  mergeCalendarItems,
  timeToMinutes,
  type CalendarAgendaItem,
  type CalendarEventFilterKind,
  type CalendarEventItem,
  type CalendarTaskDeadlineItem,
  type CalendarViewMode,
} from './calendarUtils';

interface EventFormState {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  subjectId: string;
  kind: CalendarEventKind;
  location: string;
  notes: string;
}

const PRIORITY_LABELS: Record<TaskPriority, { label: string; colorVar: string; softBgVar: string }> = {
  low: {
    label: 'Низкий',
    colorVar: 'var(--semantic-info)',
    softBgVar: 'var(--semantic-info-soft)',
  },
  medium: {
    label: 'Средний',
    colorVar: 'var(--semantic-warning)',
    softBgVar: 'var(--semantic-warning-soft)',
  },
  high: {
    label: 'Высокий',
    colorVar: 'var(--semantic-danger)',
    softBgVar: 'var(--semantic-danger-soft)',
  },
};

const HOUR_HEIGHT_PX = 56;

function buildDefaultEventForm(dateKey: string, startTime = '10:00'): EventFormState {
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = Math.min(23 * 60 + 59, startMinutes + 90);
  const endHour = String(Math.floor(endMinutes / 60)).padStart(2, '0');
  const endMin = String(endMinutes % 60).padStart(2, '0');
  return {
    title: '',
    date: dateKey,
    startTime,
    endTime: `${endHour}:${endMin}`,
    subjectId: '',
    kind: 'study',
    location: '',
    notes: '',
  };
}

export const CalendarView: React.FC = () => {
  const {
    state,
    addEvent,
    updateEvent,
    deleteEvent,
    updateTask,
    setActiveTab,
  } = useWorkspace();

  const [mode, setMode] = useState<CalendarViewMode>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  });
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<CalendarEventFilterKind>('all');
  const [showTaskDeadlines, setShowTaskDeadlines] = useState<boolean>(true);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState<EventFormState>(() =>
    buildDefaultEventForm(formatDateKey(new Date()))
  );
  const [formError, setFormError] = useState<string | null>(null);

  const [inspectingTaskId, setInspectingTaskId] = useState<string | null>(null);
  const viewContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = viewContainerRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      el,
      { opacity: 0.65, y: 8 },
      { opacity: 1, y: 0, duration: 0.26, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
  }, [mode]);

  const totalScheduledCount = useMemo(
    () => state.events.length + state.tasks.filter((t) => Boolean(t.dueDate)).length,
    [state.events.length, state.tasks]
  );

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }, []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of state.subjects) {
      map.set(s.id, s);
    }
    return map;
  }, [state.subjects]);

  const mergedByDate = useMemo(
    () =>
      mergeCalendarItems(state.events, state.tasks, {
        subjectId: subjectFilter,
        eventKind: kindFilter,
        includeTasks: showTaskDeadlines,
      }),
    [state.events, state.tasks, subjectFilter, kindFilter, showTaskDeadlines]
  );

  const monthCells = useMemo(
    () => getMonthGrid(anchorDate.getFullYear(), anchorDate.getMonth(), today),
    [anchorDate, today]
  );

  const weekRange = useMemo(() => getWeekRange(anchorDate), [anchorDate]);

  const heading = useMemo(() => formatCalendarHeading(anchorDate, mode), [anchorDate, mode]);

  const inspectingTask: TaskItem | null = useMemo(() => {
    if (!inspectingTaskId) return null;
    return state.tasks.find((t) => t.id === inspectingTaskId) ?? null;
  }, [inspectingTaskId, state.tasks]);

  const navigatePrev = () => {
    if (mode === 'month') {
      setAnchorDate((prev) => addMonths(prev, -1));
    } else if (mode === 'week') {
      setAnchorDate((prev) => addDays(prev, -7));
    } else {
      setAnchorDate((prev) => addDays(prev, -1));
    }
  };

  const navigateNext = () => {
    if (mode === 'month') {
      setAnchorDate((prev) => addMonths(prev, 1));
    } else if (mode === 'week') {
      setAnchorDate((prev) => addDays(prev, 7));
    } else {
      setAnchorDate((prev) => addDays(prev, 1));
    }
  };

  const goToday = () => {
    const now = new Date();
    setAnchorDate(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0));
  };

  const openCreateModal = (dateKey: string, startTime = '10:00') => {
    setEditingEventId(null);
    setEventForm(buildDefaultEventForm(dateKey, startTime));
    setFormError(null);
    setEventModalOpen(true);
  };

  const openEditModal = (evt: CalendarEvent) => {
    setEditingEventId(evt.id);
    setEventForm({
      title: evt.title,
      date: evt.date,
      startTime: evt.startTime,
      endTime: evt.endTime,
      subjectId: evt.subjectId ?? '',
      kind: evt.kind,
      location: evt.location ?? '',
      notes: evt.notes ?? '',
    });
    setFormError(null);
    setEventModalOpen(true);
  };

  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = eventForm.title.trim();
    if (!trimmedTitle) {
      setFormError('Введите название события.');
      return;
    }
    if (!eventForm.date) {
      setFormError('Укажите дату события.');
      return;
    }
    if (timeToMinutes(eventForm.endTime) <= timeToMinutes(eventForm.startTime)) {
      setFormError('Время окончания должно быть позже времени начала.');
      return;
    }

    const payload: Omit<CalendarEvent, 'id'> = {
      title: trimmedTitle,
      date: eventForm.date,
      startTime: eventForm.startTime,
      endTime: eventForm.endTime,
      kind: eventForm.kind,
      subjectId: eventForm.subjectId || undefined,
      location: eventForm.location.trim() || undefined,
      notes: eventForm.notes.trim() || undefined,
    };

    if (editingEventId) {
      updateEvent(editingEventId, payload);
    } else {
      addEvent(payload);
    }
    setEventModalOpen(false);
  };

  const handleDeleteEvent = () => {
    if (!editingEventId) return;
    deleteEvent(editingEventId);
    setEventModalOpen(false);
  };

  const handleToggleTaskDone = (task: TaskItem) => {
    updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
  };

  // Determine timeline bounds for Week and Day modes so early/late events never clip
  const timelineBounds = useMemo(() => {
    const visibleDateKeys =
      mode === 'week'
        ? weekRange.days.map((d) => formatDateKey(d))
        : [formatDateKey(anchorDate)];

    let minHour = 8;
    let maxHour = 22;

    for (const key of visibleDateKeys) {
      const items = getItemsForDate(mergedByDate, key);
      for (const item of items) {
        if (item.itemType === 'event') {
          const sHour = Math.floor(timeToMinutes(item.startTime) / 60);
          const eHour = Math.ceil(timeToMinutes(item.endTime) / 60);
          minHour = Math.min(minHour, sHour);
          maxHour = Math.max(maxHour, eHour);
        }
      }
    }

    minHour = Math.max(0, minHour);
    maxHour = Math.min(24, Math.max(minHour + 6, maxHour));
    const hours = Array.from({ length: maxHour - minHour }, (_, i) => minHour + i);
    return { minHour, maxHour, hours };
  }, [mode, weekRange, anchorDate, mergedByDate]);

  const visiblePeriodSummary = useMemo(() => {
    let eventCount = 0;
    let taskCount = 0;
    const keys =
      mode === 'month'
        ? monthCells.filter((c) => c.inCurrentMonth).map((c) => c.dateKey)
        : mode === 'week'
          ? weekRange.days.map((d) => formatDateKey(d))
          : [formatDateKey(anchorDate)];

    for (const key of keys) {
      for (const item of getItemsForDate(mergedByDate, key)) {
        if (item.itemType === 'event') eventCount += 1;
        else taskCount += 1;
      }
    }
    return { eventCount, taskCount };
  }, [mode, monthCells, weekRange, anchorDate, mergedByDate]);

  const renderMonthCellAgendaItem = (item: CalendarAgendaItem) => {
    if (item.itemType === 'event') {
      const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
      const kindMeta = EVENT_KIND_META[item.eventKind];
      const accentColor = subj?.color ?? kindMeta.colorVar;
      return (
        <button
          key={item.id}
          type="button"
          data-testid={`calendar-event-${item.eventId}`}
          onClick={(e) => {
            e.stopPropagation();
            openEditModal(item.event);
          }}
          className="w-full text-left px-2 py-1 rounded-[9px] text-[11px] leading-tight flex items-center gap-1.5 transition-all hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: subj ? `${subj.color}1C` : kindMeta.softBgVar,
            borderLeft: `3px solid ${accentColor}`,
            color: 'var(--ink-primary)',
          }}
          title={`${item.startTime}–${item.endTime} ${item.title}`}
        >
          <span className="tabular-nums font-semibold shrink-0" style={{ color: accentColor }}>
            {item.startTime}
          </span>
          <span className="truncate font-medium">{item.title}</span>
        </button>
      );
    }

    const subj = subjectMap.get(item.subjectId);
    const isDone = item.status === 'done';
    const prioMeta = PRIORITY_LABELS[item.priority];
    return (
      <button
        key={item.id}
        type="button"
        data-testid={`calendar-task-${item.taskId}`}
        onClick={(e) => {
          e.stopPropagation();
          setInspectingTaskId(item.taskId);
        }}
        className="w-full text-left px-2 py-1 rounded-[9px] text-[11px] leading-tight flex items-center gap-1.5 transition-all hover:opacity-90 cursor-pointer"
        style={{
          backgroundColor: 'var(--glass-surface-subtle)',
          border: `1px dashed ${isDone ? 'var(--glass-border)' : subj?.color ?? prioMeta.colorVar}`,
          color: isDone ? 'var(--ink-muted)' : 'var(--ink-primary)',
          opacity: isDone ? 0.7 : 1,
        }}
        title={`Дедлайн задачи: ${item.title}`}
      >
        <Flag
          className="w-3 h-3 shrink-0"
          style={{ color: isDone ? 'var(--semantic-success)' : prioMeta.colorVar }}
        />
        <span className={`truncate ${isDone ? 'line-through' : 'font-medium'}`}>
          {item.hasExplicitTime ? `${item.time} · ` : ''}
          {item.title}
        </span>
      </button>
    );
  };

  const renderTaskDeadlineBadge = (item: CalendarTaskDeadlineItem) => {
    const subj = subjectMap.get(item.subjectId);
    const isDone = item.status === 'done';
    const prioMeta = PRIORITY_LABELS[item.priority];

    return (
      <button
        key={item.id}
        type="button"
        data-testid={`calendar-task-${item.taskId}`}
        onClick={(e) => {
          e.stopPropagation();
          setInspectingTaskId(item.taskId);
        }}
        className="w-full text-left px-2 py-1 rounded-[10px] text-[11px] flex items-center gap-1.5 transition-all hover:opacity-90 cursor-pointer"
        style={{
          backgroundColor: isDone ? 'var(--glass-surface-subtle)' : prioMeta.softBgVar,
          border: `1px dashed ${isDone ? 'var(--glass-border)' : subj?.color ?? prioMeta.colorVar}`,
          color: isDone ? 'var(--ink-muted)' : 'var(--ink-primary)',
        }}
      >
        <Flag
          className="w-3 h-3 shrink-0"
          style={{ color: isDone ? 'var(--semantic-success)' : prioMeta.colorVar }}
        />
        <span className={`truncate flex-1 ${isDone ? 'line-through' : 'font-medium'}`}>
          {item.title}
        </span>
        {item.hasExplicitTime && (
          <span className="tabular-nums text-[10px] shrink-0" style={{ color: 'var(--ink-secondary)' }}>
            {item.time}
          </span>
        )}
      </button>
    );
  };

  return (
    <div data-testid="calendar-view" className="space-y-4 pb-6">
      {/* Header & Toolbar */}
      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
                Календарь учёбы
              </h1>
              <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Событий: <span className="tabular-nums font-medium">{visiblePeriodSummary.eventCount}</span>
                {' · '}
                Дедлайнов задач: <span className="tabular-nums font-medium">{visiblePeriodSummary.taskCount}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div
              className="inline-flex p-1 rounded-[14px]"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px solid var(--glass-border)',
              }}
            >
              {(
                [
                  { id: 'month', label: 'Месяц', testId: 'calendar-mode-month' },
                  { id: 'week', label: 'Неделя', testId: 'calendar-mode-week' },
                  { id: 'day', label: 'День', testId: 'calendar-mode-day' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={tab.testId}
                    onClick={() => setMode(tab.id)}
                    className="px-3 py-1.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--glass-surface-strong)',
                            color: 'var(--ink-primary)',
                            boxShadow: 'var(--glass-specular)',
                          }
                        : {
                            color: 'var(--ink-secondary)',
                          }
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <GlassButton
              variant="primary"
              size="md"
              data-testid="calendar-add-event"
              onClick={() => openCreateModal(formatDateKey(anchorDate))}
            >
              <Plus className="w-4 h-4" />
              <span>Событие</span>
            </GlassButton>
          </div>
        </div>

        {/* Second Row: Date Navigation & Filters */}
        <div
          className="mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center gap-2">
            <GlassButton
              variant="subtle"
              size="sm"
              data-testid="calendar-prev"
              aria-label="Предыдущий период"
              onClick={navigatePrev}
            >
              <ChevronLeft className="w-4 h-4" />
            </GlassButton>
            <GlassButton
              variant="subtle"
              size="sm"
              data-testid="calendar-today"
              onClick={goToday}
            >
              Сегодня
            </GlassButton>
            <GlassButton
              variant="subtle"
              size="sm"
              data-testid="calendar-next"
              aria-label="Следующий период"
              onClick={navigateNext}
            >
              <ChevronRight className="w-4 h-4" />
            </GlassButton>
            <h2
              data-testid="calendar-heading"
              className="text-sm sm:text-base font-semibold ml-2 capitalize"
              style={{ color: 'var(--ink-primary)' }}
            >
              {heading}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              data-testid="calendar-filter-subject"
              aria-label="Фильтр по предмету"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="glass-input px-3 py-1.5 text-xs"
            >
              <option value="all">Все предметы</option>
              {state.subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.shortCode} · {subj.name}
                </option>
              ))}
            </select>

            <select
              data-testid="calendar-filter-kind"
              aria-label="Фильтр по типу события"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as CalendarEventFilterKind)}
              className="glass-input px-3 py-1.5 text-xs"
            >
              <option value="all">Все типы</option>
              {(Object.keys(EVENT_KIND_META) as CalendarEventKind[]).map((kind) => (
                <option key={kind} value={kind}>
                  {EVENT_KIND_META[kind].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              data-testid="calendar-toggle-tasks"
              onClick={() => setShowTaskDeadlines((prev) => !prev)}
              disabled={kindFilter !== 'all'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[14px] text-xs font-medium transition-all cursor-pointer disabled:opacity-45"
              style={{
                backgroundColor:
                  showTaskDeadlines && kindFilter === 'all'
                    ? 'var(--accent-soft)'
                    : 'var(--glass-surface-subtle)',
                color:
                  showTaskDeadlines && kindFilter === 'all'
                    ? 'var(--accent-primary)'
                    : 'var(--ink-secondary)',
                border: `1px solid ${
                  showTaskDeadlines && kindFilter === 'all'
                    ? 'var(--accent-primary)'
                    : 'var(--glass-border)'
                }`,
              }}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Дедлайны задач</span>
            </button>
          </div>
        </div>
      </GlassCard>

      {/* Friendly Empty States */}
      {totalScheduledCount === 0 && (
        <GlassCard
          data-testid="calendar-empty-state"
          className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5">
            <div
              className="w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Календарь пока пуст
              </h2>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                Нажмите на любой день сетки или кнопку рядом, чтобы запланировать занятие, экзамен или личное дело. Дедлайны задач из трекера появятся здесь автоматически.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <GlassButton
              type="button"
              variant="subtle"
              size="sm"
              data-testid="calendar-empty-goto-tracker"
              onClick={() => setActiveTab('tracker')}
            >
              К задачам
            </GlassButton>
            <GlassButton
              type="button"
              variant="primary"
              size="sm"
              data-testid="calendar-empty-add-event"
              onClick={() => openCreateModal(todayKey)}
            >
              <Plus className="w-4 h-4" />
              Создать событие
            </GlassButton>
          </div>
        </GlassCard>
      )}

      {totalScheduledCount > 0 && mergedByDate.size === 0 && (
        <GlassCard
          data-testid="calendar-filtered-empty"
          className="p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
            По выбранным фильтрам событий и дедлайнов не найдено.
          </span>
          <GlassButton
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => {
              setSubjectFilter('all');
              setKindFilter('all');
              setShowTaskDeadlines(true);
            }}
          >
            Сбросить фильтры
          </GlassButton>
        </GlassCard>
      )}

      <div ref={viewContainerRef}>
      {/* MONTH VIEW */}
      {mode === 'month' && (
        <GlassCard className="p-3 sm:p-4 overflow-hidden">
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {WEEKDAY_SHORT_RU.map((dayName, idx) => (
              <div
                key={dayName}
                className="text-center text-[11px] font-semibold uppercase tracking-wider py-1"
                style={{ color: idx >= 5 ? 'var(--ink-muted)' : 'var(--ink-secondary)' }}
              >
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthCells.map((cell) => {
              const items = getItemsForDate(mergedByDate, cell.dateKey);
              const visibleItems = items.slice(0, 3);
              const overflowCount = items.length - visibleItems.length;

              return (
                <div
                  key={cell.dateKey}
                  data-testid={`calendar-day-${cell.dateKey}`}
                  onClick={() => openCreateModal(cell.dateKey)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openCreateModal(cell.dateKey);
                    }
                  }}
                  className="group min-h-[116px] p-2 rounded-[16px] flex flex-col gap-1 transition-all cursor-pointer"
                  style={{
                    backgroundColor: cell.isToday
                      ? 'var(--accent-soft)'
                      : cell.inCurrentMonth
                        ? 'var(--glass-surface-subtle)'
                        : 'transparent',
                    border: cell.isToday
                      ? '1px solid var(--accent-primary)'
                      : '1px solid var(--glass-border)',
                    opacity: cell.inCurrentMonth ? 1 : 0.52,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="tabular-nums text-xs font-semibold w-6 h-6 rounded-full flex items-center justify-center"
                      style={
                        cell.isToday
                          ? {
                              backgroundColor: 'var(--accent-primary)',
                              color: 'var(--accent-primary-ink)',
                            }
                          : {
                              color: cell.isWeekend ? 'var(--ink-muted)' : 'var(--ink-primary)',
                            }
                      }
                    >
                      {cell.dayOfMonth}
                    </span>

                    <span
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded-full"
                      style={{ color: 'var(--ink-muted)' }}
                      title="Добавить событие"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    {visibleItems.map((item) => renderMonthCellAgendaItem(item))}
                    {overflowCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAnchorDate(cell.date);
                          setMode('day');
                        }}
                        className="w-full text-left px-2 py-0.5 text-[10px] font-medium rounded-md transition-colors hover:opacity-80 cursor-pointer"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        +{overflowCount} ещё
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* WEEK VIEW */}
      {mode === 'week' && (
        <GlassCard className="p-3 sm:p-4 overflow-x-auto">
          <div className="min-w-[760px]">
            {/* Day headers */}
            <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] gap-1.5 pb-2 border-b" style={{ borderColor: 'var(--glass-border)' }}>
              <div className="text-[11px] font-medium self-end pb-1" style={{ color: 'var(--ink-muted)' }}>
                Время
              </div>
              {weekRange.days.map((day, idx) => {
                const dateKey = formatDateKey(day);
                const isDayToday = dateKey === todayKey;
                const dayTasks = getItemsForDate(mergedByDate, dateKey).filter(
                  (i): i is CalendarTaskDeadlineItem => i.itemType === 'task-deadline'
                );

                return (
                  <div
                    key={dateKey}
                    data-testid={`calendar-week-day-${dateKey}`}
                    onClick={() => openCreateModal(dateKey)}
                    className="p-2 rounded-[14px] cursor-pointer transition-all hover:opacity-90"
                    style={{
                      backgroundColor: isDayToday ? 'var(--accent-soft)' : 'var(--glass-surface-subtle)',
                      border: `1px solid ${isDayToday ? 'var(--accent-primary)' : 'var(--glass-border)'}`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                        {WEEKDAY_SHORT_RU[idx]}
                      </span>
                      <span
                        className="tabular-nums text-xs font-semibold w-6 h-6 rounded-full flex items-center justify-center"
                        style={
                          isDayToday
                            ? {
                                backgroundColor: 'var(--accent-primary)',
                                color: 'var(--accent-primary-ink)',
                              }
                            : { color: 'var(--ink-primary)' }
                        }
                      >
                        {day.getDate()}
                      </span>
                    </div>
                    {dayTasks.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        {dayTasks.map((t) => renderTaskDeadlineBadge(t))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Hourly Grid */}
            <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] gap-1.5 mt-2">
              {/* Time labels */}
              <div className="relative" style={{ height: `${timelineBounds.hours.length * HOUR_HEIGHT_PX}px` }}>
                {timelineBounds.hours.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute left-0 right-1 text-[11px] tabular-nums text-right pr-1.5 -translate-y-2"
                    style={{ top: `${idx * HOUR_HEIGHT_PX}px`, color: 'var(--ink-muted)' }}
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* 7 Day columns */}
              {weekRange.days.map((day) => {
                const dateKey = formatDateKey(day);
                const dayEvents = getItemsForDate(mergedByDate, dateKey).filter(
                  (i): i is CalendarEventItem => i.itemType === 'event'
                );
                const positioned = layoutDayTimedEvents(
                  dayEvents,
                  timelineBounds.minHour,
                  timelineBounds.maxHour,
                  HOUR_HEIGHT_PX
                );

                return (
                  <div
                    key={dateKey}
                    className="relative rounded-[14px] overflow-hidden"
                    style={{
                      height: `${timelineBounds.hours.length * HOUR_HEIGHT_PX}px`,
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    {/* Hour slots */}
                    {timelineBounds.hours.map((hour, idx) => (
                      <div
                        key={hour}
                        onClick={() =>
                          openCreateModal(dateKey, `${String(hour).padStart(2, '0')}:00`)
                        }
                        className="absolute left-0 right-0 border-t transition-colors hover:bg-[var(--accent-soft)] cursor-pointer"
                        style={{
                          top: `${idx * HOUR_HEIGHT_PX}px`,
                          height: `${HOUR_HEIGHT_PX}px`,
                          borderColor: idx === 0 ? 'transparent' : 'var(--glass-border)',
                        }}
                      />
                    ))}

                    {/* Positioned Events */}
                    {positioned.map(({ item, topPx, heightPx, column, totalColumns }) => {
                      const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                      const kindMeta = EVENT_KIND_META[item.eventKind];
                      const accentColor = subj?.color ?? kindMeta.colorVar;
                      const widthPct = 100 / totalColumns;
                      const leftPct = column * widthPct;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`calendar-event-${item.eventId}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item.event);
                          }}
                          className="absolute rounded-[11px] p-1.5 text-left overflow-hidden shadow-sm transition-all hover:z-10 hover:opacity-95 cursor-pointer"
                          style={{
                            top: `${topPx + 2}px`,
                            height: `${Math.max(24, heightPx - 4)}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            backgroundColor: subj ? `${subj.color}24` : kindMeta.softBgVar,
                            border: `1px solid ${accentColor}55`,
                            borderLeft: `3px solid ${accentColor}`,
                            color: 'var(--ink-primary)',
                          }}
                        >
                          <div className="text-[10px] tabular-nums font-semibold truncate" style={{ color: accentColor }}>
                            {item.startTime}–{item.endTime}
                          </div>
                          <div className="text-[11px] font-semibold truncate leading-tight">
                            {item.title}
                          </div>
                          {item.location && heightPx >= 56 && (
                            <div className="text-[10px] truncate mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                              {item.location}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </GlassCard>
      )}

      {/* DAY VIEW */}
      {mode === 'day' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
          {/* Left Timeline */}
          <GlassCard className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Расписание дня {isSameDay(anchorDate, today) ? '· Сегодня' : ''}
              </div>
              <GlassButton
                variant="subtle"
                size="sm"
                onClick={() => openCreateModal(formatDateKey(anchorDate))}
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить событие
              </GlassButton>
            </div>

            <div className="grid grid-cols-[56px_1fr] gap-2">
              <div className="relative" style={{ height: `${timelineBounds.hours.length * HOUR_HEIGHT_PX}px` }}>
                {timelineBounds.hours.map((hour, idx) => (
                  <div
                    key={hour}
                    className="absolute left-0 right-1 text-[11px] tabular-nums text-right pr-1.5 -translate-y-2"
                    style={{ top: `${idx * HOUR_HEIGHT_PX}px`, color: 'var(--ink-muted)' }}
                  >
                    {String(hour).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {(() => {
                const dateKey = formatDateKey(anchorDate);
                const dayEvents = getItemsForDate(mergedByDate, dateKey).filter(
                  (i): i is CalendarEventItem => i.itemType === 'event'
                );
                const positioned = layoutDayTimedEvents(
                  dayEvents,
                  timelineBounds.minHour,
                  timelineBounds.maxHour,
                  HOUR_HEIGHT_PX
                );

                return (
                  <div
                    className="relative rounded-[16px] overflow-hidden"
                    style={{
                      height: `${timelineBounds.hours.length * HOUR_HEIGHT_PX}px`,
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    {timelineBounds.hours.map((hour, idx) => (
                      <div
                        key={hour}
                        onClick={() =>
                          openCreateModal(dateKey, `${String(hour).padStart(2, '0')}:00`)
                        }
                        className="absolute left-0 right-0 border-t transition-colors hover:bg-[var(--accent-soft)] cursor-pointer"
                        style={{
                          top: `${idx * HOUR_HEIGHT_PX}px`,
                          height: `${HOUR_HEIGHT_PX}px`,
                          borderColor: idx === 0 ? 'transparent' : 'var(--glass-border)',
                        }}
                      />
                    ))}

                    {positioned.map(({ item, topPx, heightPx, column, totalColumns }) => {
                      const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                      const kindMeta = EVENT_KIND_META[item.eventKind];
                      const accentColor = subj?.color ?? kindMeta.colorVar;
                      const widthPct = 100 / totalColumns;
                      const leftPct = column * widthPct;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`calendar-event-${item.eventId}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item.event);
                          }}
                          className="absolute rounded-[14px] p-2.5 text-left overflow-hidden transition-all hover:opacity-95 cursor-pointer flex flex-col justify-between"
                          style={{
                            top: `${topPx + 2}px`,
                            height: `${Math.max(34, heightPx - 4)}px`,
                            left: `calc(${leftPct}% + 4px)`,
                            width: `calc(${widthPct}% - 8px)`,
                            backgroundColor: subj ? `${subj.color}22` : kindMeta.softBgVar,
                            border: `1px solid ${accentColor}55`,
                            borderLeft: `4px solid ${accentColor}`,
                            color: 'var(--ink-primary)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[11px] tabular-nums font-semibold"
                                style={{ color: accentColor }}
                              >
                                {item.startTime} – {item.endTime}
                              </span>
                              <span
                                className="text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0"
                                style={{
                                  backgroundColor: kindMeta.softBgVar,
                                  color: kindMeta.colorVar,
                                }}
                              >
                                {kindMeta.label}
                              </span>
                            </div>
                            <div className="text-sm font-semibold truncate mt-0.5">{item.title}</div>
                          </div>

                          {heightPx >= 64 && (
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              {subj && (
                                <SubjectPill name={subj.name} shortCode={subj.shortCode} color={subj.color} />
                              )}
                              {item.location && (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px]"
                                  style={{ color: 'var(--ink-secondary)' }}
                                >
                                  <MapPin className="w-3 h-3" />
                                  {item.location}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </GlassCard>

          {/* Right Day Agenda & Deadlines */}
          <GlassCard className="p-4 flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Лента дня и дедлайны
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                {formatShortRussianDate(formatDateKey(anchorDate))}
              </p>
            </div>

            {(() => {
              const items = getItemsForDate(mergedByDate, formatDateKey(anchorDate));
              if (items.length === 0) {
                return (
                  <div
                    className="p-6 rounded-[16px] text-center text-xs"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px dashed var(--glass-border-strong)',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    На этот день ничего не запланировано. Нажмите на сетку или «+ Событие».
                  </div>
                );
              }

              return (
                <div className="space-y-2">
                  {items.map((item) => {
                    if (item.itemType === 'event') {
                      const subj = item.subjectId ? subjectMap.get(item.subjectId) : undefined;
                      const kindMeta = EVENT_KIND_META[item.eventKind];
                      return (
                        <div
                          key={item.id}
                          onClick={() => openEditModal(item.event)}
                          className="p-3 rounded-[14px] glass-interactive cursor-pointer transition-all"
                          style={{
                            backgroundColor: 'var(--glass-surface-subtle)',
                            border: '1px solid var(--glass-border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="tabular-nums font-semibold" style={{ color: 'var(--accent-primary)' }}>
                              {item.startTime} – {item.endTime}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                              style={{ backgroundColor: kindMeta.softBgVar, color: kindMeta.colorVar }}
                            >
                              {kindMeta.label}
                            </span>
                          </div>
                          <div className="text-sm font-medium mt-1">{item.title}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            {subj && (
                              <SubjectPill name={subj.name} shortCode={subj.shortCode} color={subj.color} />
                            )}
                            {item.location && (
                              <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                                <MapPin className="w-3 h-3" />
                                {item.location}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }

                    const subj = subjectMap.get(item.subjectId);
                    const isDone = item.status === 'done';
                    const prioMeta = PRIORITY_LABELS[item.priority];

                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-[14px] transition-all"
                        style={{
                          backgroundColor: 'var(--glass-surface-subtle)',
                          border: `1px dashed ${isDone ? 'var(--glass-border)' : prioMeta.colorVar}`,
                        }}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleTaskDone(item.task)}
                            aria-label="Переключить статус задачи"
                            className="mt-0.5 cursor-pointer shrink-0"
                            style={{ color: isDone ? 'var(--semantic-success)' : 'var(--ink-secondary)' }}
                          >
                            {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              onClick={() => setInspectingTaskId(item.taskId)}
                              className={`text-sm font-medium cursor-pointer ${isDone ? 'line-through opacity-60' : ''}`}
                            >
                              {item.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span
                                className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium"
                                style={{ backgroundColor: prioMeta.softBgVar, color: prioMeta.colorVar }}
                              >
                                <Flag className="w-2.5 h-2.5" />
                                Дедлайн {item.hasExplicitTime ? item.time : ''}
                              </span>
                              {subj && (
                                <SubjectPill name={subj.name} shortCode={subj.shortCode} color={subj.color} />
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </GlassCard>
        </div>
      )}
      </div>

      {/* Create / Edit Event Modal */}
      <GlassModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEventId ? 'Редактировать событие' : 'Новое событие'}
        subtitle="Учебные занятия, самостоятельная работа, экзамены и личные планы"
      >
        <form data-testid="calendar-event-modal" onSubmit={handleSaveEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Название *
            </label>
            <input
              type="text"
              data-testid="event-title-input"
              value={eventForm.title}
              onChange={(e) => setEventForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Например: Коллоквиум по матанализу"
              className="glass-input w-full px-3.5 py-2 text-sm"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Дата
              </label>
              <input
                type="date"
                data-testid="event-date-input"
                value={eventForm.date}
                onChange={(e) => setEventForm((prev) => ({ ...prev, date: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Начало
              </label>
              <input
                type="time"
                data-testid="event-start-input"
                value={eventForm.startTime}
                onChange={(e) => setEventForm((prev) => ({ ...prev, startTime: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Окончание
              </label>
              <input
                type="time"
                data-testid="event-end-input"
                value={eventForm.endTime}
                onChange={(e) => setEventForm((prev) => ({ ...prev, endTime: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Тип события
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(EVENT_KIND_META) as CalendarEventKind[]).map((kind) => {
                const meta = EVENT_KIND_META[kind];
                const active = eventForm.kind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    data-testid={`event-kind-${kind}`}
                    onClick={() => setEventForm((prev) => ({ ...prev, kind }))}
                    className="px-3 py-2 rounded-[12px] text-xs font-medium transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? meta.softBgVar : 'var(--glass-surface-subtle)',
                      color: active ? meta.colorVar : 'var(--ink-secondary)',
                      border: `1px solid ${active ? meta.colorVar : 'var(--glass-border)'}`,
                    }}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Предмет
              </label>
              <select
                data-testid="event-subject-select"
                value={eventForm.subjectId}
                onChange={(e) => setEventForm((prev) => ({ ...prev, subjectId: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm"
              >
                <option value="">Без предмета</option>
                {state.subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.shortCode} · {subj.name}
                  </option>
                ))}
              </select>
              {state.subjects.length === 0 && (
                <p className="text-[11px] mt-1" style={{ color: 'var(--ink-muted)' }}>
                  Предметы можно добавить в разделе «Задачи и предметы».
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Аудитория / место
              </label>
              <input
                type="text"
                data-testid="event-location-input"
                value={eventForm.location}
                onChange={(e) => setEventForm((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="Например: Ауд. 304 или Zoom"
                className="glass-input w-full px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Заметки
            </label>
            <textarea
              rows={2}
              data-testid="event-notes-input"
              value={eventForm.notes}
              onChange={(e) => setEventForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Что подготовить или взять с собой…"
              className="glass-input w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>

          {formError && (
            <div
              className="px-3 py-2 rounded-[12px] text-xs font-medium"
              style={{
                backgroundColor: 'var(--semantic-danger-soft)',
                color: 'var(--semantic-danger)',
              }}
            >
              {formError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {editingEventId && (
                <GlassButton
                  type="button"
                  variant="danger"
                  size="sm"
                  data-testid="calendar-delete-event"
                  onClick={handleDeleteEvent}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Удалить
                </GlassButton>
              )}
            </div>
            <div className="flex items-center gap-2">
              <GlassButton type="button" variant="ghost" onClick={() => setEventModalOpen(false)}>
                Отмена
              </GlassButton>
              <GlassButton type="submit" variant="primary" data-testid="calendar-save-event">
                {editingEventId ? 'Сохранить' : 'Создать'}
              </GlassButton>
            </div>
          </div>
        </form>
      </GlassModal>

      {/* Task Deadline Quick Modal */}
      <GlassModal
        open={Boolean(inspectingTask)}
        onClose={() => setInspectingTaskId(null)}
        title="Дедлайн задачи"
        subtitle="Синхронизировано с разделом «Задачи и предметы»"
        maxWidth="max-w-md"
      >
        {inspectingTask && (() => {
          const subj = subjectMap.get(inspectingTask.subjectId);
          const prioMeta = PRIORITY_LABELS[inspectingTask.priority];
          const isDone = inspectingTask.status === 'done';
          const doneSubs = inspectingTask.subtasks.filter((s) => s.done).length;

          return (
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {subj && (
                    <SubjectPill name={subj.name} shortCode={subj.shortCode} color={subj.color} size="sm" />
                  )}
                  <span
                    className="text-[11px] px-2.5 py-0.5 rounded-full font-medium"
                    style={{ backgroundColor: prioMeta.softBgVar, color: prioMeta.colorVar }}
                  >
                    Приоритет: {prioMeta.label}
                  </span>
                </div>
                <h3 className={`text-base font-semibold ${isDone ? 'line-through opacity-60' : ''}`}>
                  {inspectingTask.title}
                </h3>
                {inspectingTask.description && (
                  <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                    {inspectingTask.description}
                  </p>
                )}
              </div>

              <div
                className="p-3 rounded-[14px] flex flex-wrap items-center gap-4 text-xs"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {inspectingTask.dueDate && (
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    {formatShortRussianDate(inspectingTask.dueDate)}
                    {inspectingTask.dueTime ? `, ${inspectingTask.dueTime}` : ''}
                  </span>
                )}
                {inspectingTask.subtasks.length > 0 && (
                  <span className="tabular-nums">
                    Подзадачи: {doneSubs} / {inspectingTask.subtasks.length}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <GlassButton
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={() => handleToggleTaskDone(inspectingTask)}
                >
                  {isDone ? (
                    <>
                      <Circle className="w-3.5 h-3.5" />
                      Вернуть в работу
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Отметить выполненной
                    </>
                  )}
                </GlassButton>

                <GlassButton
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setInspectingTaskId(null);
                    setActiveTab('tracker');
                  }}
                >
                  <span>Открыть в трекере</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </GlassButton>
              </div>
            </div>
          );
        })()}
      </GlassModal>
    </div>
  );
};
