import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  CloudRain,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { GlassButton, GlassCard, SubjectPill } from '../../components/GlassUI';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { AmbientTrack, FocusMode, FocusSession } from '../../types/domain';
import { ambientAudio } from './ambientAudio';
import {
  buildSevenDayFocusSeries,
  DEEP_TARGET_MINUTES,
  FOCUS_MODE_META,
  formatTimerSeconds,
  getFocusSummary,
  getModeDurationSeconds,
  isStudyFocusMode,
} from './focusUtils';
import './focus.css';

const MODE_ORDER: FocusMode[] = ['pomodoro', 'deep', 'short_break', 'long_break'];

const AMBIENT_TRACKS: Array<{
  id: AmbientTrack;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'none', label: 'Тишина', hint: 'Без фона', icon: VolumeX },
  { id: 'rain', label: 'Дождь', hint: 'Мягкие капли', icon: CloudRain },
  { id: 'brown', label: 'Тёплый шум', hint: 'Глубокий фон', icon: Waves },
  { id: 'lofi', label: 'Эмбиент', hint: 'Тёплый аккорд', icon: Music2 },
];

const RING_SIZE = 252;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE * 2) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatSessionTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (isSameDay) return `Сегодня, ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) return `Вчера, ${timeStr}`;

  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + `, ${timeStr}`;
}

export const FocusView: React.FC = () => {
  const { state, logFocusSession, updateSettings } = useWorkspace();
  const { settings, subjects, focusSessions } = state;

  const [mode, setMode] = useState<FocusMode>('pomodoro');
  const [isRunning, setIsRunning] = useState(false);
  const [seconds, setSeconds] = useState<number>(() =>
    getModeDurationSeconds('pomodoro', settings)
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => subjects[0]?.id ?? ''
  );
  const [sessionNote, setSessionNote] = useState('');
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const sessionStartedAtRef = useRef<string | null>(null);
  const hasProgressedRef = useRef(false);
  const prevPlannedDurationRef = useRef<number>(getModeDurationSeconds('pomodoro', settings));

  const modeMeta = FOCUS_MODE_META[mode];
  const plannedSeconds = useMemo(
    () => getModeDurationSeconds(mode, settings),
    [mode, settings]
  );

  // Sync timer duration when settings change while timer is idle at initial state
  useEffect(() => {
    if (!modeMeta.isCountUp && !isRunning && !hasProgressedRef.current) {
      if (prevPlannedDurationRef.current !== plannedSeconds) {
        setSeconds(plannedSeconds);
      }
    }
    prevPlannedDurationRef.current = plannedSeconds;
  }, [plannedSeconds, modeMeta.isCountUp, isRunning]);

  // Keep selected subject valid if subjects list changes
  useEffect(() => {
    if (selectedSubjectId && !subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(subjects[0]?.id ?? '');
    }
  }, [subjects, selectedSubjectId]);

  // Sync Web Audio ambient engine with settings and clean up on unmount
  useEffect(() => {
    ambientAudio.setTrack(settings.ambientTrack, settings.ambientVolume);
  }, [settings.ambientTrack, settings.ambientVolume]);

  useEffect(() => {
    return () => {
      ambientAudio.stop();
    };
  }, []);

  const finalizeSession = useCallback(
    (durationMinutes: number, completedMode: FocusMode) => {
      const completedAt = new Date().toISOString();
      const startedAt =
        sessionStartedAtRef.current ??
        new Date(Date.now() - durationMinutes * 60_000).toISOString();

      if (isStudyFocusMode(completedMode)) {
        logFocusSession({
          subjectId: selectedSubjectId || undefined,
          mode: completedMode,
          durationMinutes: Math.max(1, durationMinutes),
          startedAt,
          completedAt,
          note: sessionNote.trim() || undefined,
        });
        setCompletionBanner(
          `Записана сессия «${FOCUS_MODE_META[completedMode].label}» · ${Math.max(1, durationMinutes)} мин`
        );
      } else {
        setCompletionBanner(`«${FOCUS_MODE_META[completedMode].label}» завершён — можно возвращаться к работе`);
      }

      if (settings.soundEnabled) {
        ambientAudio.playCompletionChime(Math.max(0.4, settings.ambientVolume));
      }

      const notifyTitle = isStudyFocusMode(completedMode)
        ? 'Сессия фокуса завершена'
        : 'Перерыв завершён';
      const notifyBody = isStudyFocusMode(completedMode)
        ? `Записано ${Math.max(1, durationMinutes)} мин (${FOCUS_MODE_META[completedMode].label}).`
        : 'Время вернуться к следующему учебному интервалу.';
      void window.electronAPI?.notify(notifyTitle, notifyBody);

      sessionStartedAtRef.current = null;
      hasProgressedRef.current = false;
      setSessionNote('');
    },
    [
      logFocusSession,
      selectedSubjectId,
      sessionNote,
      settings.ambientVolume,
      settings.soundEnabled,
    ]
  );

  // Ticker interval
  useEffect(() => {
    if (!isRunning) return;

    const timerId = window.setInterval(() => {
      hasProgressedRef.current = true;
      setSeconds((prev) => {
        if (modeMeta.isCountUp) {
          return prev + 1;
        }
        return Math.max(0, prev - 1);
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [isRunning, modeMeta.isCountUp]);

  // Handle natural countdown completion at 00:00
  useEffect(() => {
    if (!isRunning || modeMeta.isCountUp || seconds > 0) return;

    setIsRunning(false);
    const completedMinutes = Math.max(1, Math.round(plannedSeconds / 60));
    finalizeSession(completedMinutes, mode);
    setSeconds(plannedSeconds);
  }, [isRunning, modeMeta.isCountUp, seconds, plannedSeconds, mode, finalizeSession]);

  const handleSelectMode = (nextMode: FocusMode) => {
    setIsRunning(false);
    setMode(nextMode);
    setSeconds(getModeDurationSeconds(nextMode, settings));
    sessionStartedAtRef.current = null;
    hasProgressedRef.current = false;
    setCompletionBanner(null);
  };

  const handleToggleStartPause = () => {
    setCompletionBanner(null);
    if (!isRunning) {
      if (!sessionStartedAtRef.current) {
        sessionStartedAtRef.current = new Date().toISOString();
      }
      if (!modeMeta.isCountUp && seconds === 0) {
        setSeconds(plannedSeconds);
      }
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    setSeconds(plannedSeconds);
    sessionStartedAtRef.current = null;
    hasProgressedRef.current = false;
    setCompletionBanner(null);
  };

  const elapsedSeconds = modeMeta.isCountUp
    ? seconds
    : Math.max(0, plannedSeconds - seconds);

  const canCompleteEarly = isRunning || elapsedSeconds > 0 || hasProgressedRef.current;

  const handleCompleteEarly = () => {
    if (!canCompleteEarly) return;
    setIsRunning(false);
    const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
    finalizeSession(minutes, mode);
    setSeconds(plannedSeconds);
  };

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const ringColor = activeSubject?.color ?? 'var(--accent-primary)';

  // Progress ratio: countdown unwinds smoothly from 1 -> 0; deep count-up fills over 50-minute reference cycle
  const progressRatio = useMemo(() => {
    if (modeMeta.isCountUp) {
      const targetSec = DEEP_TARGET_MINUTES * 60;
      if (seconds <= 0) return 0;
      const mod = seconds % targetSec;
      return mod === 0 ? 1 : mod / targetSec;
    }
    if (plannedSeconds <= 0) return 0;
    return Math.max(0, Math.min(1, seconds / plannedSeconds));
  }, [modeMeta.isCountUp, plannedSeconds, seconds]);

  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);

  const summary = useMemo(() => getFocusSummary(focusSessions), [focusSessions]);
  const sevenDaySeries = useMemo(
    () => buildSevenDayFocusSeries(focusSessions),
    [focusSessions]
  );
  const maxWeekMinutes = useMemo(
    () => Math.max(30, ...sevenDaySeries.map((d) => d.minutes)),
    [sevenDaySeries]
  );

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const recentSessions: FocusSession[] = useMemo(
    () => focusSessions.slice(0, 7),
    [focusSessions]
  );

  return (
    <div data-testid="focus-view" className="space-y-4 pb-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
            Таймер фокуса
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
            Глубокая концентрация, эмбиент-звуки и статистика учебных сессий
          </p>
        </div>
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs"
          style={{
            backgroundColor: 'var(--glass-surface-subtle)',
            border: '1px solid var(--glass-border)',
            color: 'var(--ink-secondary)',
          }}
        >
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
          <span className="tabular-nums font-medium" style={{ color: 'var(--ink-primary)' }}>
            {summary.todayMinutes} мин
          </span>
          <span>сегодня</span>
        </div>
      </div>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Primary Timer Card */}
        <GlassCard elevated className="focus-card-enter xl:col-span-7 p-5 sm:p-6 flex flex-col items-center">
          {/* Mode Switcher */}
          <div
            className="w-full grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-[18px]"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              border: '1px solid var(--glass-border)',
            }}
          >
            {MODE_ORDER.map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  data-testid={`focus-mode-${m}`}
                  onClick={() => handleSelectMode(m)}
                  className="px-3 py-2 rounded-[13px] text-xs font-medium transition-all duration-200 cursor-pointer truncate"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--glass-surface-strong)',
                          color: 'var(--ink-primary)',
                          border: '1px solid var(--glass-border-strong)',
                          boxShadow: '0 4px 12px -4px rgba(0,0,0,0.08)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--ink-secondary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  {FOCUS_MODE_META[m].shortLabel}
                </button>
              );
            })}
          </div>

          <p className="text-xs mt-3 text-center" style={{ color: 'var(--ink-secondary)' }}>
            {modeMeta.description}
          </p>

          {/* Crisp Anti-Aliased SVG Circular Progress Ring */}
          <div
            data-testid="focus-ring-container"
            data-running={isRunning ? 'true' : 'false'}
            className={`relative my-5 flex items-center justify-center ${
              isRunning ? 'focus-ring-breathing' : ''
            }`}
          >
            {/* Soft breathing glow behind active timer ring */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-3 rounded-full transition-opacity duration-500 ${
                isRunning ? 'focus-aura-pulse' : 'opacity-0'
              }`}
              style={{
                background: `radial-gradient(circle, ${
                  activeSubject?.color ? `${activeSubject.color}2E` : 'var(--accent-soft)'
                } 0%, transparent 70%)`,
              }}
            />

            <svg
              width={RING_SIZE}
              height={RING_SIZE}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              className="relative overflow-visible select-none"
              aria-hidden="true"
            >
              {/* Subtle inner precision hairline */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS - 14}
                fill="none"
                stroke="var(--glass-border)"
                strokeWidth={1}
                strokeDasharray="3 5"
              />
              {/* Background ring track */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="var(--glass-border-strong)"
                strokeWidth={RING_STROKE}
                opacity={0.55}
              />
              {/* Active progress arc */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke={ringColor}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                style={{
                  transition: 'stroke-dashoffset 360ms cubic-bezier(0.22, 1, 0.36, 1), stroke 220ms ease',
                }}
              />
            </svg>

            {/* Center Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span
                className="text-[11px] font-medium uppercase tracking-wider mb-1"
                style={{ color: 'var(--ink-muted)' }}
              >
                {modeMeta.label}
              </span>
              <div
                data-testid="focus-timer-display"
                className="text-5xl font-semibold tracking-tight tabular-nums leading-none"
                style={{ color: 'var(--ink-primary)' }}
              >
                {formatTimerSeconds(seconds)}
              </div>
              <div className="mt-2.5 h-5 flex items-center justify-center">
                {activeSubject && isStudyFocusMode(mode) ? (
                  <SubjectPill
                    name={activeSubject.name}
                    shortCode={activeSubject.shortCode}
                    color={activeSubject.color}
                  />
                ) : (
                  <span className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    {isRunning
                      ? 'Сессия активна'
                      : modeMeta.isCountUp
                        ? `Ориентир ${DEEP_TARGET_MINUTES} мин`
                        : 'Готов к запуску'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Completion Banner */}
          {completionBanner && (
            <div
              role="status"
              className="w-full max-w-md mb-4 px-3.5 py-2 rounded-[14px] flex items-center justify-center gap-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--semantic-success-soft)',
                color: 'var(--semantic-success)',
                border: '1px solid var(--glass-border)',
              }}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{completionBanner}</span>
            </div>
          )}

          {/* Action Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
            <GlassButton
              type="button"
              variant="primary"
              size="lg"
              data-testid="focus-start-pause"
              onClick={handleToggleStartPause}
              className="min-w-[148px]"
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4" />
                  Пауза
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  {hasProgressedRef.current ? 'Продолжить' : 'Старт'}
                </>
              )}
            </GlassButton>

            <GlassButton
              type="button"
              variant="subtle"
              size="lg"
              data-testid="focus-reset"
              onClick={handleReset}
              aria-label="Сбросить таймер"
            >
              <RotateCcw className="w-4 h-4" />
              Сброс
            </GlassButton>

            <GlassButton
              type="button"
              variant="subtle"
              size="lg"
              data-testid="focus-complete-early"
              disabled={!canCompleteEarly}
              onClick={handleCompleteEarly}
            >
              <CheckCircle2 className="w-4 h-4" />
              {isStudyFocusMode(mode) ? 'Завершить и записать' : 'Завершить перерыв'}
            </GlassButton>
          </div>

          {/* Subject & Optional Note Inputs */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-12 gap-3 mt-6 pt-5 border-t" style={{ borderColor: 'var(--glass-border)' }}>
            <div className="sm:col-span-5">
              <label
                htmlFor="focus-subject-select"
                className="block text-[11px] font-medium mb-1.5"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Предмет
              </label>
              <select
                id="focus-subject-select"
                data-testid="focus-subject-select"
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="glass-input w-full px-3 py-2 text-xs"
              >
                <option value="">Без привязки к предмету</option>
                {subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.shortCode} · {subj.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-7">
              <label
                htmlFor="focus-note-input"
                className="block text-[11px] font-medium mb-1.5"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Цель сессии (необязательно)
              </label>
              <input
                id="focus-note-input"
                data-testid="focus-note-input"
                type="text"
                value={sessionNote}
                onChange={(e) => setSessionNote(e.target.value)}
                placeholder="Например: решить задачи № 14–18"
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>
        </GlassCard>

        {/* Right Bento Column: Soundscape + Today Stats + 7-Day Chart + Recent Log */}
        <div className="xl:col-span-5 space-y-4">
          {/* Ambient Sound Synthesizer Card */}
          <GlassCard className="focus-card-enter p-4 sm:p-5" style={{ animationDelay: '45ms' }}>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <h2 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Звуковой фон
                </h2>
              </div>

              <button
                type="button"
                onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: settings.soundEnabled
                    ? 'var(--accent-soft)'
                    : 'var(--glass-surface-subtle)',
                  color: settings.soundEnabled ? 'var(--accent-primary)' : 'var(--ink-muted)',
                  border: '1px solid var(--glass-border)',
                }}
                title="Звуковой сигнал по окончании интервала"
              >
                {settings.soundEnabled ? (
                  <Bell className="w-3 h-3" />
                ) : (
                  <BellOff className="w-3 h-3" />
                )}
                <span>{settings.soundEnabled ? 'Сигнал вкл.' : 'Без сигнала'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AMBIENT_TRACKS.map((track) => {
                const Icon = track.icon;
                const active = settings.ambientTrack === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`focus-ambient-${track.id}`}
                    onClick={() => updateSettings({ ambientTrack: track.id })}
                    className="p-2.5 rounded-[14px] text-left transition-all cursor-pointer"
                    style={{
                      backgroundColor: active
                        ? 'var(--accent-soft)'
                        : 'var(--glass-surface-subtle)',
                      border: `1px solid ${
                        active ? 'var(--accent-primary)' : 'var(--glass-border)'
                      }`,
                    }}
                  >
                    <Icon
                      className="w-4 h-4 mb-1.5"
                    />
                    <div
                      className="text-xs font-medium truncate"
                      style={{ color: 'var(--ink-primary)' }}
                    >
                      {track.label}
                    </div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      {track.hint}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Volume Slider */}
            <div className="mt-3.5 flex items-center gap-3">
              <span className="text-[11px] shrink-0" style={{ color: 'var(--ink-secondary)' }}>
                Громкость
              </span>
              <input
                type="range"
                aria-label="Громкость фонового звука"
                data-testid="focus-ambient-volume"
                min={0}
                max={1}
                step={0.05}
                value={settings.ambientVolume}
                onChange={(e) => updateSettings({ ambientVolume: Number(e.target.value) })}
                className="w-full accent-[var(--accent-primary)] cursor-pointer"
              />
              <span
                className="text-xs tabular-nums w-9 text-right shrink-0"
                style={{ color: 'var(--ink-primary)' }}
              >
                {Math.round(settings.ambientVolume * 100)}%
              </span>
            </div>
          </GlassCard>

          {/* Bento Stats Row */}
          <div
            className="focus-card-enter grid grid-cols-2 gap-3"
            style={{ animationDelay: '90ms' }}
          >
            <GlassCard className="p-4">
              <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Сегодня в фокусе
              </div>
              <div
                data-testid="focus-today-minutes"
                className="text-2xl font-semibold tabular-nums mt-1"
                style={{ color: 'var(--ink-primary)' }}
              >
                {summary.todayMinutes} мин
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--ink-muted)' }}>
                Сессий сегодня: {summary.todaySessionsCount}
              </div>
            </GlassCard>

            <GlassCard className="p-4">
              <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Завершённые сессии
              </div>
              <div
                data-testid="focus-total-sessions"
                className="text-2xl font-semibold tabular-nums mt-1"
                style={{ color: 'var(--ink-primary)' }}
              >
                {summary.totalSessionsCount}
              </div>
              <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                Всего {summary.totalMinutes} мин
              </div>
            </GlassCard>
          </div>

          {/* 7-Day Focus Bar Chart */}
          <GlassCard className="focus-card-enter p-4 sm:p-5" style={{ animationDelay: '135ms' }}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Активность за 7 дней
              </h2>
              <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                {summary.totalMinutes > 0 ? 'минуты фокуса' : 'чистый старт'}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-4">
              {sevenDaySeries.map((day) => {
                const heightPct =
                  day.minutes > 0 ? Math.max(12, Math.round((day.minutes / maxWeekMinutes) * 100)) : 6;
                return (
                  <div
                    key={day.dateKey}
                    className="h-full flex flex-col items-center justify-end gap-1.5"
                    title={`${day.dayNumber} · ${day.weekdayLabel}: ${day.minutes} мин`}
                  >
                    <span
                      className="text-[10px] tabular-nums h-3 leading-none"
                      style={{ color: day.minutes > 0 ? 'var(--ink-secondary)' : 'transparent' }}
                    >
                      {day.minutes > 0 ? day.minutes : '0'}
                    </span>
                    <div
                      className="w-full max-w-[26px] flex-1 flex items-end justify-center rounded-full p-0.5"
                      style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
                    >
                      <div
                        className="w-full rounded-full transition-all duration-300"
                        style={{
                          height: `${heightPct}%`,
                          backgroundColor: day.isToday
                            ? 'var(--accent-primary)'
                            : day.minutes > 0
                              ? 'var(--accent-ring)'
                              : 'var(--glass-border)',
                        }}
                      />
                    </div>
                    <span
                      className="text-[11px] font-medium"
                      style={{
                        color: day.isToday ? 'var(--accent-primary)' : 'var(--ink-muted)',
                      }}
                    >
                      {day.weekdayLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* Recent Session Log */}
          <GlassCard className="focus-card-enter p-4 sm:p-5" style={{ animationDelay: '180ms' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <h2 className="text-sm font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Журнал сессий
                </h2>
              </div>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                {focusSessions.length}
              </span>
            </div>

            {recentSessions.length === 0 ? (
              <div
                data-testid="focus-empty-log"
                className="py-6 px-4 text-center rounded-[16px] flex flex-col items-center"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  border: '1px dashed var(--glass-border-strong)',
                }}
              >
                <div
                  className="w-9 h-9 rounded-[12px] flex items-center justify-center mb-2.5"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="text-xs font-medium" style={{ color: 'var(--ink-primary)' }}>
                  Журнал сессий пока пуст
                </div>
                <p className="text-[11px] mt-1 max-w-[240px]" style={{ color: 'var(--ink-muted)' }}>
                  Нажмите «Старт», чтобы зафиксировать первую учебную сессию и открыть статистику.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {recentSessions.map((session) => {
                  const subj = session.subjectId ? subjectMap.get(session.subjectId) : undefined;
                  return (
                    <div
                      key={session.id}
                      className="px-3 py-2.5 rounded-[14px] flex items-start justify-between gap-2.5"
                      style={{
                        backgroundColor: 'var(--glass-surface-subtle)',
                        border: '1px solid var(--glass-border)',
                      }}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {subj ? (
                            <SubjectPill
                              name={subj.name}
                              shortCode={subj.shortCode}
                              color={subj.color}
                            />
                          ) : (
                            <span
                              className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                              style={{
                                backgroundColor: 'var(--glass-surface-strong)',
                                color: 'var(--ink-secondary)',
                              }}
                            >
                              Общий фокус
                            </span>
                          )}
                          <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            {FOCUS_MODE_META[session.mode]?.label ?? session.mode}
                          </span>
                        </div>
                        {session.note && (
                          <p className="text-xs truncate" style={{ color: 'var(--ink-primary)' }}>
                            {session.note}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className="text-xs font-semibold tabular-nums"
                          style={{ color: 'var(--ink-primary)' }}
                        >
                          {session.durationMinutes} мин
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                          {formatSessionTimestamp(session.completedAt)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </div>
      </div>
    </div>
  );
};
