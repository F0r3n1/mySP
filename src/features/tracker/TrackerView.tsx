import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleDot,
  Columns3,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassModal, SubjectPill } from '../../components/GlassUI';
import { createId, useWorkspace } from '../../context/WorkspaceContext';
import type {
  Subject,
  SubtaskItem,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';
import {
  SUBJECT_COLOR_SWATCHES,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  computeSubjectMetrics,
  computeTrackerSummary,
  filterAndSortTasks,
  formatTaskDueLabel,
  getSubtaskProgress,
  groupTasksByStatus,
  removeSubtaskFromList,
  suggestShortCode,
  toggleSubtaskInList,
} from './trackerUtils';

type TrackerSectionTab = 'all' | 'tasks' | 'subjects';
type TaskViewMode = 'list' | 'kanban';

interface SubjectFormState {
  name: string;
  shortCode: string;
  color: string;
  teacher: string;
  room: string;
  goalHoursPerWeek: number;
}

interface TaskFormState {
  title: string;
  description: string;
  subjectId: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  dueTime: string;
  subtasks: SubtaskItem[];
}

const KANBAN_COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done'];

function createDefaultSubjectForm(): SubjectFormState {
  return {
    name: '',
    shortCode: '',
    color: SUBJECT_COLOR_SWATCHES[0].hex,
    teacher: '',
    room: '',
    goalHoursPerWeek: 5,
  };
}

function createDefaultTaskForm(defaultSubjectId: string, status: TaskStatus = 'todo'): TaskFormState {
  return {
    title: '',
    description: '',
    subjectId: defaultSubjectId,
    status,
    priority: 'medium',
    dueDate: '',
    dueTime: '',
    subtasks: [],
  };
}

export const TrackerView: React.FC = () => {
  const {
    state,
    addSubject,
    updateSubject,
    deleteSubject,
    addTask,
    updateTask,
    deleteTask,
  } = useWorkspace();

  const [sectionTab, setSectionTab] = useState<TrackerSectionTab>('all');
  const [taskViewMode, setTaskViewMode] = useState<TaskViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');

  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [inlineSubtaskDrafts, setInlineSubtaskDrafts] = useState<Record<string, string>>({});
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  // Subject modal state
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjectForm, setSubjectForm] = useState<SubjectFormState>(createDefaultSubjectForm);
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);
  const [deletingSubject, setDeletingSubject] = useState<Subject | null>(null);

  // Task modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskForm, setTaskForm] = useState<TaskFormState>(() =>
    createDefaultTaskForm(state.subjects[0]?.id ?? '')
  );
  const [modalSubtaskDraft, setModalSubtaskDraft] = useState('');
  const [taskFormError, setTaskFormError] = useState<string | null>(null);

  const summaryRef = useRef<HTMLDivElement>(null);
  const subjectsSectionRef = useRef<HTMLDivElement>(null);
  const tasksSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (summaryRef.current) {
      gsap.fromTo(
        Array.from(summaryRef.current.children),
        { opacity: 0.65, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.28,
          stagger: 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        }
      );
    }
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (subjectsSectionRef.current) {
      gsap.fromTo(
        Array.from(subjectsSectionRef.current.children),
        { opacity: 0.65, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.26,
          stagger: 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        }
      );
    }
  }, [sectionTab]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (tasksSectionRef.current) {
      gsap.fromTo(
        Array.from(tasksSectionRef.current.children),
        { opacity: 0.65, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.25,
          stagger: 0.035,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        }
      );
    }
  }, [sectionTab, taskViewMode]);

  const resetTaskFilters = () => {
    setSearchQuery('');
    setSubjectFilter('all');
    setPriorityFilter('all');
    setStatusFilter('all');
  };

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of state.subjects) {
      map.set(s.id, s);
    }
    return map;
  }, [state.subjects]);

  const summary = useMemo(
    () => computeTrackerSummary(state.subjects, state.tasks, state.focusSessions),
    [state.subjects, state.tasks, state.focusSessions]
  );

  const subjectMetricsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeSubjectMetrics>>();
    for (const subj of state.subjects) {
      map.set(subj.id, computeSubjectMetrics(subj, state.tasks, state.focusSessions));
    }
    return map;
  }, [state.subjects, state.tasks, state.focusSessions]);

  const filteredTasks = useMemo(
    () =>
      filterAndSortTasks(state.tasks, {
        search: searchQuery,
        subjectId: subjectFilter,
        priority: priorityFilter,
        status: taskViewMode === 'kanban' ? 'all' : statusFilter,
      }),
    [state.tasks, searchQuery, subjectFilter, priorityFilter, statusFilter, taskViewMode]
  );

  const kanbanGroups = useMemo(() => groupTasksByStatus(filteredTasks), [filteredTasks]);

  const openCreateSubjectModal = () => {
    setEditingSubjectId(null);
    setSubjectForm(createDefaultSubjectForm());
    setSubjectFormError(null);
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (subj: Subject) => {
    setEditingSubjectId(subj.id);
    setSubjectForm({
      name: subj.name,
      shortCode: subj.shortCode,
      color: subj.color,
      teacher: subj.teacher ?? '',
      room: subj.room ?? '',
      goalHoursPerWeek: subj.goalHoursPerWeek,
    });
    setSubjectFormError(null);
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = subjectForm.name.trim();
    if (!trimmedName) {
      setSubjectFormError('Введите название предмета.');
      return;
    }

    const code = (subjectForm.shortCode.trim() || suggestShortCode(trimmedName)).toUpperCase();
    const goal = Math.max(1, Math.min(80, Number(subjectForm.goalHoursPerWeek) || 1));

    const payload = {
      name: trimmedName,
      shortCode: code,
      color: subjectForm.color,
      teacher: subjectForm.teacher.trim() || undefined,
      room: subjectForm.room.trim() || undefined,
      goalHoursPerWeek: goal,
    };

    if (editingSubjectId) {
      updateSubject(editingSubjectId, payload);
    } else {
      addSubject(payload);
    }
    setSubjectModalOpen(false);
  };

  const confirmDeleteSubject = () => {
    if (!deletingSubject) return;
    if (subjectFilter === deletingSubject.id) {
      setSubjectFilter('all');
    }
    deleteSubject(deletingSubject.id);
    setDeletingSubject(null);
  };

  const openCreateTaskModal = (initialStatus: TaskStatus = 'todo') => {
    const defaultSubjectId =
      subjectFilter !== 'all' && subjectMap.has(subjectFilter)
        ? subjectFilter
        : state.subjects[0]?.id ?? '';
    setEditingTaskId(null);
    setTaskForm(createDefaultTaskForm(defaultSubjectId, initialStatus));
    setModalSubtaskDraft('');
    setTaskFormError(null);
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setTaskForm({
      title: task.title,
      description: task.description ?? '',
      subjectId: task.subjectId,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? '',
      dueTime: task.dueTime ?? '',
      subtasks: task.subtasks.map((st) => ({ ...st })),
    });
    setModalSubtaskDraft('');
    setTaskFormError(null);
    setTaskModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = taskForm.title.trim();
    if (!trimmedTitle) {
      setTaskFormError('Введите название задачи.');
      return;
    }
    if (!taskForm.subjectId) {
      setTaskFormError('Выберите предмет или сначала добавьте новый.');
      return;
    }

    const payload: Omit<TaskItem, 'id' | 'createdAt'> = {
      title: trimmedTitle,
      description: taskForm.description.trim() || undefined,
      subjectId: taskForm.subjectId,
      status: taskForm.status,
      priority: taskForm.priority,
      dueDate: taskForm.dueDate || undefined,
      dueTime: taskForm.dueDate && taskForm.dueTime ? taskForm.dueTime : undefined,
      subtasks: taskForm.subtasks,
    };

    if (editingTaskId) {
      updateTask(editingTaskId, payload);
    } else {
      addTask(payload);
    }
    setTaskModalOpen(false);
  };

  const handleAddModalSubtask = () => {
    const title = modalSubtaskDraft.trim();
    if (!title) return;
    setTaskForm((prev) => ({
      ...prev,
      subtasks: [...prev.subtasks, { id: createId('st'), title, done: false }],
    }));
    setModalSubtaskDraft('');
  };

  const handleToggleTaskComplete = (task: TaskItem) => {
    updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
  };

  const handleToggleExpandTask = (taskId: string) => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleToggleInlineSubtask = (task: TaskItem, subtaskId: string) => {
    updateTask(task.id, {
      subtasks: toggleSubtaskInList(task.subtasks, subtaskId),
    });
  };

  const handleRemoveInlineSubtask = (task: TaskItem, subtaskId: string) => {
    updateTask(task.id, {
      subtasks: removeSubtaskFromList(task.subtasks, subtaskId),
    });
  };

  const handleAddInlineSubtask = (task: TaskItem) => {
    const draft = (inlineSubtaskDrafts[task.id] ?? '').trim();
    if (!draft) return;
    updateTask(task.id, {
      subtasks: [...task.subtasks, { id: createId('st'), title: draft, done: false }],
    });
    setInlineSubtaskDrafts((prev) => ({ ...prev, [task.id]: '' }));
  };

  const handleKanbanDrop = (targetStatus: TaskStatus) => {
    if (draggedTaskId) {
      updateTask(draggedTaskId, { status: targetStatus });
    }
    setDraggedTaskId(null);
    setDragOverColumn(null);
  };

  const renderStatusIcon = (status: TaskStatus) => {
    if (status === 'done') return <CheckCircle2 className="w-5 h-5" />;
    if (status === 'in_progress') return <CircleDot className="w-5 h-5" />;
    return <Circle className="w-5 h-5" />;
  };

  return (
    <div data-testid="tracker-view" className="space-y-4 pb-6">
      {/* Top Summary Strip */}
      <div ref={summaryRef} className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <GlassCard className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Выполнение задач
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums">
              {summary.doneTasks} / {summary.totalTasks}
            </span>
            <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--semantic-success)' }}>
              {summary.completionPct}%
            </span>
          </div>
          <div
            className="mt-2 h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${summary.completionPct}%`,
                backgroundColor: 'var(--semantic-success)',
              }}
            />
          </div>
        </GlassCard>

        <GlassCard className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Активный поток
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums">{summary.inProgressTasks}</span>
            <span className="text-xs" style={{ color: 'var(--semantic-info)' }}>
              в работе
            </span>
          </div>
          <div className="mt-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            В очереди: <span className="tabular-nums font-medium">{summary.todoTasks}</span>
          </div>
        </GlassCard>

        <GlassCard className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Высокий приоритет
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums">{summary.highPriorityOpen}</span>
            <span
              className="text-xs font-medium"
              style={{
                color: summary.highPriorityOpen > 0 ? 'var(--semantic-danger)' : 'var(--ink-muted)',
              }}
            >
              {summary.highPriorityOpen > 0 ? 'требуют внимания' : 'всё спокойно'}
            </span>
          </div>
          <div className="mt-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            Среди незавершённых задач
          </div>
        </GlassCard>

        <GlassCard className="p-3.5">
          <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
            Фокус за неделю
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums">
              {summary.weeklyFocusHours} ч
            </span>
            <span className="text-xs tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
              цель {summary.totalWeeklyGoalHours} ч
            </span>
          </div>
          <div className="mt-2 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            Активных предметов: <span className="tabular-nums font-medium">{summary.totalSubjects}</span>
          </div>
        </GlassCard>
      </div>

      {/* Header & Section Tabs */}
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
              <ListChecks className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">Задачи и предметы</h1>
              <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                Учебная нагрузка, дедлайны и прогресс по дисциплинам
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Section sub-tabs */}
            <div
              className="inline-flex p-1 rounded-[14px]"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px solid var(--glass-border)',
              }}
            >
              {(
                [
                  { id: 'all', label: 'Обзор', testId: 'tracker-tab-all' },
                  { id: 'tasks', label: 'Задачи', testId: 'tracker-tab-tasks' },
                  { id: 'subjects', label: 'Предметы', testId: 'tracker-tab-subjects' },
                ] as const
              ).map((tab) => {
                const active = sectionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={tab.testId}
                    onClick={() => setSectionTab(tab.id)}
                    className="px-3 py-1.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--glass-surface-strong)',
                            color: 'var(--ink-primary)',
                            boxShadow: 'var(--glass-specular)',
                          }
                        : { color: 'var(--ink-secondary)' }
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <GlassButton
              variant="subtle"
              size="md"
              data-testid="tracker-add-subject"
              onClick={openCreateSubjectModal}
            >
              <Plus className="w-4 h-4" />
              <span>Предмет</span>
            </GlassButton>

            <GlassButton
              variant="primary"
              size="md"
              data-testid="tracker-add-task"
              onClick={() => openCreateTaskModal('todo')}
            >
              <Plus className="w-4 h-4" />
              <span>Задача</span>
            </GlassButton>
          </div>
        </div>
      </GlassCard>

      {/* SUBJECTS SECTION */}
      {(sectionTab === 'all' || sectionTab === 'subjects') && (
        <section aria-label="Предметы" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <span>Предметы</span>
              <span
                className="text-xs font-normal tabular-nums"
                style={{ color: 'var(--ink-muted)' }}
              >
                ({state.subjects.length})
              </span>
            </h2>
          </div>

          {state.subjects.length === 0 ? (
            <GlassCard data-testid="tracker-subjects-empty" className="p-6 text-center">
              <div
                className="w-10 h-10 rounded-[14px] mx-auto mb-3 flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                  border: '1px solid var(--glass-border)',
                }}
              >
                <BookOpen className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold">Предметы ещё не созданы</p>
              <p className="text-xs mt-1 mb-4 max-w-md mx-auto leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                Добавьте учебные дисциплины, чтобы группировать задачи, выбирать цвета и отслеживать цель по часам в неделю.
              </p>
              <GlassButton
                variant="primary"
                size="sm"
                data-testid="tracker-empty-add-subject"
                onClick={openCreateSubjectModal}
              >
                <Plus className="w-4 h-4" />
                Создать предмет
              </GlassButton>
            </GlassCard>
          ) : (
            <div
              ref={subjectsSectionRef}
              className={`grid gap-3 ${
                sectionTab === 'subjects'
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
              }`}
            >
              {state.subjects.map((subj) => {
                const metrics = subjectMetricsMap.get(subj.id);
                if (!metrics) return null;

                return (
                  <GlassCard
                    key={subj.id}
                    data-testid={`subject-card-${subj.id}`}
                    className="p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <SubjectPill
                          name={subj.name}
                          shortCode={subj.shortCode}
                          color={subj.color}
                          size="sm"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Редактировать предмет ${subj.name}`}
                            data-testid={`subject-edit-${subj.id}`}
                            onClick={() => openEditSubjectModal(subj)}
                            className="p-1.5 rounded-[10px] transition-colors hover:opacity-80 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--glass-surface-subtle)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Удалить предмет ${subj.name}`}
                            data-testid={`subject-delete-${subj.id}`}
                            onClick={() => setDeletingSubject(subj)}
                            className="p-1.5 rounded-[10px] transition-colors hover:opacity-80 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--semantic-danger-soft)',
                              color: 'var(--semantic-danger)',
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {(subj.teacher || subj.room) && (
                        <div
                          className="mt-2 text-xs truncate"
                          style={{ color: 'var(--ink-secondary)' }}
                        >
                          {[subj.teacher, subj.room].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-1">
                      {/* Tasks progress */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span style={{ color: 'var(--ink-secondary)' }}>Задачи</span>
                          <span className="tabular-nums font-semibold">
                            {metrics.doneTasks} / {metrics.totalTasks}
                          </span>
                        </div>
                        <div
                          className="h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${metrics.taskCompletionPct}%`,
                              backgroundColor: subj.color,
                            }}
                          />
                        </div>
                      </div>

                      {/* Focus goal progress */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span style={{ color: 'var(--ink-secondary)' }}>Фокус за неделю</span>
                          <span className="tabular-nums font-semibold">
                            {metrics.focusHoursThisWeek} / {metrics.goalHoursPerWeek} ч
                          </span>
                        </div>
                        <div
                          className="h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${metrics.goalCompletionPct}%`,
                              backgroundColor: subj.color,
                              opacity: 0.78,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TASKS SECTION */}
      {(sectionTab === 'all' || sectionTab === 'tasks') && (
        <section aria-label="Задачи" className="space-y-3">
          {/* Tasks Filter & Mode Bar */}
          <GlassCard className="p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* View mode toggle: List / Kanban */}
              <div
                className="inline-flex p-1 rounded-[14px]"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  border: '1px solid var(--glass-border)',
                }}
              >
                <button
                  type="button"
                  data-testid="tracker-mode-list"
                  onClick={() => setTaskViewMode('list')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer"
                  style={
                    taskViewMode === 'list'
                      ? {
                          backgroundColor: 'var(--glass-surface-strong)',
                          color: 'var(--ink-primary)',
                          boxShadow: 'var(--glass-specular)',
                        }
                      : { color: 'var(--ink-secondary)' }
                  }
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Список</span>
                </button>
                <button
                  type="button"
                  data-testid="tracker-mode-kanban"
                  onClick={() => setTaskViewMode('kanban')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium transition-all cursor-pointer"
                  style={
                    taskViewMode === 'kanban'
                      ? {
                          backgroundColor: 'var(--glass-surface-strong)',
                          color: 'var(--ink-primary)',
                          boxShadow: 'var(--glass-specular)',
                        }
                      : { color: 'var(--ink-secondary)' }
                  }
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  <span>Канбан</span>
                </button>
              </div>

              {/* Search & Filters */}
              <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                <div className="relative min-w-[200px] flex-1 sm:flex-initial sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--ink-muted)' }}
                  />
                  <input
                    type="text"
                    data-testid="tracker-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск задач и подзадач…"
                    className="glass-input w-full pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>

                <select
                  data-testid="tracker-filter-subject"
                  aria-label="Фильтр задач по предмету"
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
                  data-testid="tracker-filter-priority"
                  aria-label="Фильтр задач по приоритету"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
                  className="glass-input px-3 py-1.5 text-xs"
                >
                  <option value="all">Любой приоритет</option>
                  <option value="high">Высокий</option>
                  <option value="medium">Средний</option>
                  <option value="low">Низкий</option>
                </select>

                {taskViewMode === 'list' && (
                  <select
                    data-testid="tracker-filter-status"
                    aria-label="Фильтр задач по статусу"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as TaskStatus | 'all')}
                    className="glass-input px-3 py-1.5 text-xs"
                  >
                    <option value="all">Все статусы</option>
                    <option value="todo">К выполнению</option>
                    <option value="in_progress">В работе</option>
                    <option value="done">Готово</option>
                  </select>
                )}
              </div>
            </div>
          </GlassCard>

          {/* LIST VIEW */}
          {taskViewMode === 'list' && (
            <div ref={tasksSectionRef} data-testid="tracker-list-view" className="space-y-2.5">
              {state.tasks.length === 0 ? (
                <GlassCard data-testid="tracker-tasks-empty" className="p-7 text-center">
                  <div
                    className="w-10 h-10 rounded-[14px] mx-auto mb-3 flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-primary)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold">Список задач пока пуст</p>
                  <p className="text-xs mt-1 mb-4 max-w-md mx-auto leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                    {state.subjects.length === 0
                      ? 'Сначала создайте хотя бы один предмет, а затем добавляйте задания, дедлайны и чек-листы подзадач.'
                      : 'Добавьте первую учебную задачу, укажите приоритет, дедлайн и разбейте её на подзадачи.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {state.subjects.length === 0 && (
                      <GlassButton
                        variant="subtle"
                        size="sm"
                        onClick={openCreateSubjectModal}
                      >
                        <Plus className="w-4 h-4" />
                        Создать предмет
                      </GlassButton>
                    )}
                    <GlassButton
                      variant={state.subjects.length === 0 ? 'subtle' : 'primary'}
                      size="sm"
                      data-testid="tracker-empty-add-task"
                      onClick={() => openCreateTaskModal('todo')}
                    >
                      <Plus className="w-4 h-4" />
                      Добавить задачу
                    </GlassButton>
                  </div>
                </GlassCard>
              ) : filteredTasks.length === 0 ? (
                <GlassCard data-testid="tracker-tasks-filtered-empty" className="p-7 text-center">
                  <p className="text-sm font-medium">По заданным фильтрам задач не найдено</p>
                  <p className="text-xs mt-1 mb-3" style={{ color: 'var(--ink-secondary)' }}>
                    Сбросьте поиск или фильтры, чтобы снова увидеть весь список.
                  </p>
                  <GlassButton variant="subtle" size="sm" onClick={resetTaskFilters}>
                    Сбросить фильтры
                  </GlassButton>
                </GlassCard>
              ) : (
                filteredTasks.map((task) => {
                  const subj = subjectMap.get(task.subjectId);
                  const prioMeta = TASK_PRIORITY_META[task.priority];
                  const statusMeta = TASK_STATUS_META[task.status];
                  const dueInfo = formatTaskDueLabel(task.dueDate, task.dueTime, task.status);
                  const subProgress = getSubtaskProgress(task.subtasks);
                  const isExpanded = Boolean(expandedTaskIds[task.id]);
                  const isDone = task.status === 'done';

                  return (
                    <GlassCard
                      key={task.id}
                      data-testid={`task-card-${task.id}`}
                      className="p-4 transition-all"
                    >
                      <div className="flex items-start gap-3">
                        {/* Complete Toggle */}
                        <button
                          type="button"
                          data-testid={`task-toggle-${task.id}`}
                          aria-label={
                            isDone ? `Вернуть задачу ${task.title} в работу` : `Завершить задачу ${task.title}`
                          }
                          onClick={() => handleToggleTaskComplete(task)}
                          className="mt-0.5 shrink-0 transition-transform active:scale-90 cursor-pointer"
                          style={{
                            color: isDone
                              ? 'var(--semantic-success)'
                              : task.status === 'in_progress'
                                ? 'var(--semantic-info)'
                                : 'var(--ink-secondary)',
                          }}
                        >
                          {renderStatusIcon(task.status)}
                        </button>

                        {/* Main Task Body */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3
                                className={`text-sm font-semibold leading-snug ${
                                  isDone ? 'line-through opacity-60' : ''
                                }`}
                              >
                                {task.title}
                              </h3>
                              {task.description && (
                                <p
                                  className="text-xs mt-1 leading-relaxed"
                                  style={{ color: 'var(--ink-secondary)' }}
                                >
                                  {task.description}
                                </p>
                              )}
                            </div>

                            {/* Quick Controls */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                data-testid={`task-status-select-${task.id}`}
                                aria-label={`Статус задачи ${task.title}`}
                                value={task.status}
                                onChange={(e) =>
                                  updateTask(task.id, { status: e.target.value as TaskStatus })
                                }
                                className="glass-input px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                                style={{ color: statusMeta.colorVar }}
                              >
                                <option value="todo">К выполнению</option>
                                <option value="in_progress">В работе</option>
                                <option value="done">Готово</option>
                              </select>

                              <button
                                type="button"
                                data-testid={`task-expand-${task.id}`}
                                aria-label="Подзадачи"
                                onClick={() => handleToggleExpandTask(task.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[10px] text-[11px] font-medium transition-colors hover:opacity-85 cursor-pointer"
                                style={{
                                  backgroundColor: isExpanded
                                    ? 'var(--accent-soft)'
                                    : 'var(--glass-surface-subtle)',
                                  color: isExpanded ? 'var(--accent-primary)' : 'var(--ink-secondary)',
                                }}
                              >
                                <span>
                                  Подзадачи{subProgress.total > 0 ? ` (${subProgress.done}/${subProgress.total})` : ''}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                data-testid={`task-edit-${task.id}`}
                                aria-label={`Редактировать задачу ${task.title}`}
                                onClick={() => openEditTaskModal(task)}
                                className="p-1.5 rounded-[10px] transition-colors hover:opacity-80 cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--glass-surface-subtle)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                data-testid={`task-delete-${task.id}`}
                                aria-label={`Удалить задачу ${task.title}`}
                                onClick={() => deleteTask(task.id)}
                                className="p-1.5 rounded-[10px] transition-colors hover:opacity-80 cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--semantic-danger-soft)',
                                  color: 'var(--semantic-danger)',
                                }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Badges row */}
                          <div className="flex flex-wrap items-center gap-2 mt-2.5">
                            {subj && (
                              <SubjectPill
                                name={subj.name}
                                shortCode={subj.shortCode}
                                color={subj.color}
                              />
                            )}

                            <span
                              className="text-[11px] px-2.5 py-0.5 rounded-full font-medium"
                              style={{
                                backgroundColor: prioMeta.softBgVar,
                                color: prioMeta.colorVar,
                              }}
                            >
                              {prioMeta.label}
                            </span>

                            {dueInfo && (
                              <span
                                className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full tabular-nums font-medium"
                                style={{
                                  backgroundColor: dueInfo.isOverdue
                                    ? 'var(--semantic-danger-soft)'
                                    : 'var(--glass-surface-subtle)',
                                  color: dueInfo.isOverdue
                                    ? 'var(--semantic-danger)'
                                    : dueInfo.isToday
                                      ? 'var(--accent-primary)'
                                      : 'var(--ink-secondary)',
                                  border: '1px solid var(--glass-border)',
                                }}
                              >
                                <CalendarClock className="w-3 h-3" />
                                {dueInfo.isOverdue ? `Просрочено · ${dueInfo.label}` : dueInfo.label}
                              </span>
                            )}
                          </div>

                          {/* Expandable Interactive Subtasks Checklist */}
                          {isExpanded && (
                            <div
                              data-testid={`task-subtasks-panel-${task.id}`}
                              className="mt-3 pt-3 border-t space-y-2"
                              style={{ borderColor: 'var(--glass-border)' }}
                            >
                              {task.subtasks.length > 0 ? (
                                <div className="space-y-1.5">
                                  {task.subtasks.map((st) => (
                                    <div
                                      key={st.id}
                                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[11px]"
                                      style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
                                    >
                                      <button
                                        type="button"
                                        data-testid={`subtask-toggle-${st.id}`}
                                        onClick={() => handleToggleInlineSubtask(task, st.id)}
                                        className="flex items-center gap-2 text-left text-xs flex-1 min-w-0 cursor-pointer"
                                      >
                                        <span
                                          className="w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 transition-colors"
                                          style={
                                            st.done
                                              ? {
                                                  backgroundColor: 'var(--semantic-success)',
                                                  color: '#fff',
                                                }
                                              : {
                                                  border: '1.5px solid var(--ink-muted)',
                                                }
                                          }
                                        >
                                          {st.done && <Check className="w-3 h-3" />}
                                        </span>
                                        <span
                                          className={`truncate ${
                                            st.done ? 'line-through opacity-60' : ''
                                          }`}
                                        >
                                          {st.title}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Удалить подзадачу ${st.title}`}
                                        onClick={() => handleRemoveInlineSubtask(task, st.id)}
                                        className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                                        style={{ color: 'var(--ink-muted)' }}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                                  Подзадач пока нет — разбейте задачу на небольшие шаги.
                                </p>
                              )}

                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  data-testid={`task-inline-subtask-input-${task.id}`}
                                  value={inlineSubtaskDrafts[task.id] ?? ''}
                                  onChange={(e) =>
                                    setInlineSubtaskDrafts((prev) => ({
                                      ...prev,
                                      [task.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddInlineSubtask(task);
                                    }
                                  }}
                                  placeholder="Новая подзадача…"
                                  className="glass-input flex-1 px-3 py-1.5 text-xs"
                                />
                                <GlassButton
                                  type="button"
                                  variant="subtle"
                                  size="sm"
                                  data-testid={`task-inline-subtask-add-${task.id}`}
                                  onClick={() => handleAddInlineSubtask(task)}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Добавить
                                </GlassButton>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </GlassCard>
                  );
                })
              )}
            </div>
          )}

          {/* KANBAN VIEW */}
          {taskViewMode === 'kanban' && (
            <div className="space-y-3">
              {state.tasks.length === 0 && (
                <GlassCard
                  data-testid="tracker-kanban-empty"
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-xs" style={{ color: 'var(--ink-secondary)' }}>
                    <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span>Канбан-доска готова. Добавьте первую задачу или нажмите «+» в нужной колонке.</span>
                  </div>
                  <GlassButton
                    variant="primary"
                    size="sm"
                    onClick={() => openCreateTaskModal('todo')}
                  >
                    <Plus className="w-4 h-4" />
                    Добавить задачу
                  </GlassButton>
                </GlassCard>
              )}
              <div
                ref={tasksSectionRef}
                data-testid="tracker-kanban-view"
                className="grid grid-cols-1 md:grid-cols-3 gap-3.5"
              >
              {KANBAN_COLUMNS.map((colStatus) => {
                const colMeta = TASK_STATUS_META[colStatus];
                const colTasks = kanbanGroups[colStatus];
                const isDropActive = dragOverColumn === colStatus;

                return (
                  <GlassCard
                    key={colStatus}
                    data-testid={`tracker-kanban-col-${colStatus}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverColumn(colStatus);
                    }}
                    onDragLeave={() => setDragOverColumn(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleKanbanDrop(colStatus);
                    }}
                    className="p-3.5 flex flex-col gap-3 min-h-[340px] transition-all"
                    style={
                      isDropActive
                        ? {
                            borderColor: 'var(--accent-primary)',
                            backgroundColor: 'var(--accent-soft)',
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--glass-border)' }}>
                      <div className="flex items-center gap-2">
                        <span style={{ color: colMeta.colorVar }}>{renderStatusIcon(colStatus)}</span>
                        <h3 className="text-xs font-semibold uppercase tracking-wider">
                          {colMeta.label}
                        </h3>
                        <span
                          className="tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: 'var(--glass-surface-subtle)',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          {colTasks.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openCreateTaskModal(colStatus)}
                        aria-label={`Добавить задачу в колонку ${colMeta.label}`}
                        className="p-1 rounded-[9px] transition-colors hover:opacity-80 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--glass-surface-subtle)',
                          color: 'var(--ink-secondary)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-2.5 flex-1">
                      {colTasks.length === 0 ? (
                        <div
                          className="p-5 rounded-[14px] text-center text-xs"
                          style={{
                            backgroundColor: 'var(--glass-surface-subtle)',
                            border: '1px dashed var(--glass-border-strong)',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          Перетащите задачу сюда или нажмите +
                        </div>
                      ) : (
                        colTasks.map((task) => {
                          const subj = subjectMap.get(task.subjectId);
                          const prioMeta = TASK_PRIORITY_META[task.priority];
                          const dueInfo = formatTaskDueLabel(task.dueDate, task.dueTime, task.status);
                          const subProgress = getSubtaskProgress(task.subtasks);
                          const colIndex = KANBAN_COLUMNS.indexOf(colStatus);
                          const prevStatus = colIndex > 0 ? KANBAN_COLUMNS[colIndex - 1] : null;
                          const nextStatus =
                            colIndex < KANBAN_COLUMNS.length - 1 ? KANBAN_COLUMNS[colIndex + 1] : null;

                          return (
                            <div
                              key={task.id}
                              draggable
                              onDragStart={() => setDraggedTaskId(task.id)}
                              onDragEnd={() => {
                                setDraggedTaskId(null);
                                setDragOverColumn(null);
                              }}
                              data-testid={`kanban-card-${task.id}`}
                              className="p-3 rounded-[16px] glass-interactive transition-all space-y-2 cursor-grab active:cursor-grabbing"
                              style={{
                                backgroundColor: 'var(--glass-surface-subtle)',
                                border: '1px solid var(--glass-border)',
                              }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditTaskModal(task)}
                                  className={`text-left text-xs font-semibold leading-snug hover:underline cursor-pointer ${
                                    task.status === 'done' ? 'line-through opacity-60' : ''
                                  }`}
                                >
                                  {task.title}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`task-toggle-${task.id}`}
                                  aria-label={`Переключить статус задачи ${task.title}`}
                                  onClick={() => handleToggleTaskComplete(task)}
                                  className="shrink-0 cursor-pointer"
                                  style={{
                                    color:
                                      task.status === 'done'
                                        ? 'var(--semantic-success)'
                                        : 'var(--ink-muted)',
                                  }}
                                >
                                  {renderStatusIcon(task.status)}
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {subj && (
                                  <SubjectPill
                                    name={subj.shortCode}
                                    color={subj.color}
                                  />
                                )}
                                <span
                                  className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                                  style={{
                                    backgroundColor: prioMeta.softBgVar,
                                    color: prioMeta.colorVar,
                                  }}
                                >
                                  {prioMeta.label}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1 text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                                <div className="flex items-center gap-2 min-w-0">
                                  {dueInfo && (
                                    <span
                                      className="tabular-nums truncate"
                                      style={{
                                        color: dueInfo.isOverdue
                                          ? 'var(--semantic-danger)'
                                          : 'var(--ink-secondary)',
                                      }}
                                    >
                                      {dueInfo.label}
                                    </span>
                                  )}
                                  {subProgress.total > 0 && (
                                    <span className="tabular-nums">
                                      ✓ {subProgress.done}/{subProgress.total}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {prevStatus && (
                                    <button
                                      type="button"
                                      aria-label={`Переместить в ${TASK_STATUS_META[prevStatus].label}`}
                                      onClick={() => updateTask(task.id, { status: prevStatus })}
                                      className="p-1 rounded-md hover:opacity-80 cursor-pointer"
                                      style={{ backgroundColor: 'var(--glass-surface-strong)' }}
                                    >
                                      <ArrowLeft className="w-3 h-3" />
                                    </button>
                                  )}
                                  {nextStatus && (
                                    <button
                                      type="button"
                                      aria-label={`Переместить в ${TASK_STATUS_META[nextStatus].label}`}
                                      onClick={() => updateTask(task.id, { status: nextStatus })}
                                      className="p-1 rounded-md hover:opacity-80 cursor-pointer"
                                      style={{ backgroundColor: 'var(--glass-surface-strong)' }}
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </GlassCard>
                );
              })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Subject Create / Edit Modal */}
      <GlassModal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={editingSubjectId ? 'Редактировать предмет' : 'Новый предмет'}
        subtitle="Дисциплина, цветовая метка и недельная цель по часам"
      >
        <form data-testid="subject-modal" onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Название предмета *
              </label>
              <input
                type="text"
                data-testid="subject-name-input"
                value={subjectForm.name}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Например: Линейная алгебра"
                className="glass-input w-full px-3.5 py-2 text-sm"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Код
              </label>
              <input
                type="text"
                maxLength={6}
                data-testid="subject-code-input"
                value={subjectForm.shortCode}
                onChange={(e) =>
                  setSubjectForm((prev) => ({ ...prev, shortCode: e.target.value.toUpperCase() }))
                }
                placeholder="ЛИН"
                className="glass-input w-full px-3 py-2 text-sm uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: 'var(--ink-secondary)' }}>
              Цветовой акцент
            </label>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLOR_SWATCHES.map((swatch) => {
                const selected = subjectForm.color.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    data-testid={`subject-swatch-${swatch.id}`}
                    aria-label={swatch.label}
                    onClick={() => setSubjectForm((prev) => ({ ...prev, color: swatch.hex }))}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs transition-all cursor-pointer"
                    style={{
                      backgroundColor: selected ? `${swatch.hex}24` : 'var(--glass-surface-subtle)',
                      border: `1.5px solid ${selected ? swatch.hex : 'var(--glass-border)'}`,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span>{swatch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Преподаватель
              </label>
              <input
                type="text"
                data-testid="subject-teacher-input"
                value={subjectForm.teacher}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, teacher: e.target.value }))}
                placeholder="Имя преподавателя"
                className="glass-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Аудитория
              </label>
              <input
                type="text"
                data-testid="subject-room-input"
                value={subjectForm.room}
                onChange={(e) => setSubjectForm((prev) => ({ ...prev, room: e.target.value }))}
                placeholder="Ауд. 304"
                className="glass-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Цель (ч/нед)
              </label>
              <input
                type="number"
                min={1}
                max={80}
                data-testid="subject-goal-input"
                value={subjectForm.goalHoursPerWeek}
                onChange={(e) =>
                  setSubjectForm((prev) => ({
                    ...prev,
                    goalHoursPerWeek: Number(e.target.value) || 1,
                  }))
                }
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {subjectFormError && (
            <div
              className="px-3 py-2 rounded-[12px] text-xs font-medium"
              style={{
                backgroundColor: 'var(--semantic-danger-soft)',
                color: 'var(--semantic-danger)',
              }}
            >
              {subjectFormError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setSubjectModalOpen(false)}>
              Отмена
            </GlassButton>
            <GlassButton type="submit" variant="primary" data-testid="subject-save-btn">
              {editingSubjectId ? 'Сохранить' : 'Создать предмет'}
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Subject Delete Confirm Modal */}
      <GlassModal
        open={Boolean(deletingSubject)}
        onClose={() => setDeletingSubject(null)}
        title="Удалить предмет?"
        maxWidth="max-w-sm"
      >
        {deletingSubject && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              Предмет «{deletingSubject.name}» и связанные с ним задачи (
              {state.tasks.filter((t) => t.subjectId === deletingSubject.id).length}) будут удалены из
              трекера.
            </p>
            <div className="flex items-center justify-end gap-2">
              <GlassButton type="button" variant="ghost" onClick={() => setDeletingSubject(null)}>
                Отмена
              </GlassButton>
              <GlassButton
                type="button"
                variant="danger"
                data-testid="subject-confirm-delete"
                onClick={confirmDeleteSubject}
              >
                Удалить
              </GlassButton>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Task Create / Edit Modal */}
      <GlassModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTaskId ? 'Редактировать задачу' : 'Новая задача'}
        subtitle="Дедлайн синхронизируется с календарём, подзадачи помогают разбить объём"
      >
        <form data-testid="task-modal" onSubmit={handleSaveTask} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Название задачи *
            </label>
            <input
              type="text"
              data-testid="task-title-input"
              value={taskForm.title}
              onChange={(e) => setTaskForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Например: Решить типовой вариант №4"
              className="glass-input w-full px-3.5 py-2 text-sm"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Описание
            </label>
            <textarea
              rows={2}
              data-testid="task-desc-input"
              value={taskForm.description}
              onChange={(e) => setTaskForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Ссылки, номера заданий или заметки…"
              className="glass-input w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Предмет *
              </label>
              <select
                data-testid="task-subject-select"
                value={taskForm.subjectId}
                onChange={(e) => setTaskForm((prev) => ({ ...prev, subjectId: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm"
              >
                {state.subjects.length === 0 && <option value="">Нет предметов</option>}
                {state.subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.shortCode} · {subj.name}
                  </option>
                ))}
              </select>
              {state.subjects.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTaskModalOpen(false);
                    openCreateSubjectModal();
                  }}
                  className="mt-1 text-[11px] font-medium underline cursor-pointer"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  Создать предмет сейчас
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Приоритет
              </label>
              <select
                data-testid="task-priority-select"
                value={taskForm.priority}
                onChange={(e) =>
                  setTaskForm((prev) => ({ ...prev, priority: e.target.value as TaskPriority }))
                }
                className="glass-input w-full px-3 py-2 text-sm"
              >
                <option value="low">Низкий</option>
                <option value="medium">Средний</option>
                <option value="high">Высокий</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Статус
              </label>
              <select
                data-testid="task-status-select"
                value={taskForm.status}
                onChange={(e) =>
                  setTaskForm((prev) => ({ ...prev, status: e.target.value as TaskStatus }))
                }
                className="glass-input w-full px-3 py-2 text-sm"
              >
                <option value="todo">К выполнению</option>
                <option value="in_progress">В работе</option>
                <option value="done">Готово</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Срок (дата)
              </label>
              <input
                type="date"
                data-testid="task-duedate-input"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm((prev) => ({ ...prev, dueDate: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Время
              </label>
              <input
                type="time"
                data-testid="task-duetime-input"
                value={taskForm.dueTime}
                disabled={!taskForm.dueDate}
                onChange={(e) => setTaskForm((prev) => ({ ...prev, dueTime: e.target.value }))}
                className="glass-input w-full px-3 py-2 text-sm tabular-nums disabled:opacity-50"
              />
            </div>
          </div>

          {/* Subtasks Editor */}
          <div
            className="p-3 rounded-[16px] space-y-2.5"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              border: '1px solid var(--glass-border)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Чек-лист подзадач
              </span>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                {taskForm.subtasks.filter((s) => s.done).length} / {taskForm.subtasks.length}
              </span>
            </div>

            {taskForm.subtasks.length > 0 && (
              <div className="space-y-1.5">
                {taskForm.subtasks.map((st) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setTaskForm((prev) => ({
                          ...prev,
                          subtasks: toggleSubtaskInList(prev.subtasks, st.id),
                        }))
                      }
                      className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <span
                        className="w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0"
                        style={
                          st.done
                            ? { backgroundColor: 'var(--semantic-success)', color: '#fff' }
                            : { border: '1.5px solid var(--ink-muted)' }
                        }
                      >
                        {st.done && <Check className="w-3 h-3" />}
                      </span>
                      <span className={`truncate ${st.done ? 'line-through opacity-60' : ''}`}>
                        {st.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить подзадачу ${st.title}`}
                      onClick={() =>
                        setTaskForm((prev) => ({
                          ...prev,
                          subtasks: removeSubtaskFromList(prev.subtasks, st.id),
                        }))
                      }
                      className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="modal-subtask-input"
                value={modalSubtaskDraft}
                onChange={(e) => setModalSubtaskDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddModalSubtask();
                  }
                }}
                placeholder="Добавить шаг…"
                className="glass-input flex-1 px-3 py-1.5 text-xs"
              />
              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                data-testid="modal-subtask-add"
                onClick={handleAddModalSubtask}
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить
              </GlassButton>
            </div>
          </div>

          {taskFormError && (
            <div
              className="px-3 py-2 rounded-[12px] text-xs font-medium"
              style={{
                backgroundColor: 'var(--semantic-danger-soft)',
                color: 'var(--semantic-danger)',
              }}
            >
              {taskFormError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {editingTaskId && (
                <GlassButton
                  type="button"
                  variant="danger"
                  size="sm"
                  data-testid="task-modal-delete"
                  onClick={() => {
                    deleteTask(editingTaskId);
                    setTaskModalOpen(false);
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Удалить
                </GlassButton>
              )}
            </div>
            <div className="flex items-center gap-2">
              <GlassButton type="button" variant="ghost" onClick={() => setTaskModalOpen(false)}>
                Отмена
              </GlassButton>
              <GlassButton type="submit" variant="primary" data-testid="task-save-btn">
                {editingTaskId ? 'Сохранить' : 'Создать задачу'}
              </GlassButton>
            </div>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};
