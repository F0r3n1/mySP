import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  BookOpen,
  Calendar as CalendarIcon,
  CheckSquare,
  FileText,
  Layers,
  LayoutDashboard,
  Moon,
  PenTool,
  RotateCcw,
  Settings,
  Sun,
  Timer,
} from 'lucide-react';
import { GlassButton, GlassModal } from './components/GlassUI';
import { useWorkspace } from './context/WorkspaceContext';
import { AnkiView } from './features/anki';
import { BoardView } from './features/board';
import { CalendarView } from './features/calendar';
import { DashboardView } from './features/dashboard';
import { FocusView } from './features/focus';
import { NotesView } from './features/notes';
import { TrackerView } from './features/tracker';
import type { TabId } from './types/domain';

interface NavItem {
  id: TabId;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Обзор', shortcut: '1', icon: LayoutDashboard },
  { id: 'calendar', label: 'Календарь', shortcut: '2', icon: CalendarIcon },
  { id: 'focus', label: 'Фокус', shortcut: '3', icon: Timer },
  { id: 'anki', label: 'Карточки', shortcut: '4', icon: Layers },
  { id: 'tracker', label: 'Задачи и предметы', shortcut: '5', icon: CheckSquare },
  { id: 'notes', label: 'Конспекты', shortcut: '6', icon: FileText },
  { id: 'board', label: 'Доска', shortcut: '7', icon: PenTool },
];

export default function App() {
  const {
    state,
    isReady,
    activeTab,
    setActiveTab,
    toggleTheme,
    updateSettings,
    resetToDemoData,
  } = useWorkspace();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const dueCardsCount = useMemo(() => {
    const now = Date.now();
    return state.cards.filter((c) => new Date(c.dueAt).getTime() <= now).length;
  }, [state.cards]);

  const openTasksCount = useMemo(
    () => state.tasks.filter((t) => t.status !== 'done').length,
    [state.tasks]
  );

  // Subtle spatial tab transition respecting prefers-reduced-motion
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      el,
      { opacity: 0.25, y: 10 },
      { opacity: 1, y: 0, duration: 0.28, ease: 'power3.out', clearProps: 'transform' }
    );
  }, [activeTab]);

  // Global keyboard shortcuts Ctrl+1..7 for instant tab switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < NAV_ITEMS.length) {
        e.preventDefault();
        setActiveTab(NAV_ITEMS[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab]);

  if (!isReady) {
    return (
      <div className="liquid-backdrop h-full w-full flex items-center justify-center">
        <div className="glass-panel px-8 py-6 text-sm" style={{ color: 'var(--ink-secondary)' }}>
          Загрузка рабочего пространства…
        </div>
      </div>
    );
  }

  const isBoardFullBleed = activeTab === 'board';

  return (
    <div className="liquid-backdrop h-full w-full flex flex-col overflow-hidden select-none">
      {/* Subtle Desktop Drag Header */}
      <header className="app-drag-region h-9 shrink-0 flex items-center justify-between px-4 pr-36">
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          />
          <span>Atelier Study</span>
          <span style={{ color: 'var(--ink-muted)' }}>·</span>
          <span style={{ color: 'var(--ink-muted)' }}>
            {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
          </span>
        </div>
        <div className="app-no-drag flex items-center gap-2">
          <span
            className="hidden sm:inline-flex text-[11px] px-2.5 py-0.5 rounded-full"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              color: 'var(--ink-muted)',
              border: '1px solid var(--glass-border)',
            }}
          >
            {state.settings.theme === 'light' ? 'Тёплый бежевый' : 'Графитовый серый'}
          </span>
        </div>
      </header>

      {/* Main Desktop Shell */}
      <div className="flex-1 min-h-0 flex gap-3 px-3 pb-3">
        {/* Left Liquid Glass Navigation Rail */}
        <aside
          aria-label="Основная навигация"
          className="glass-panel w-[250px] shrink-0 flex flex-col justify-between p-3.5"
        >
          <div className="space-y-4">
            {/* Brand Card */}
            <div className="flex items-center gap-3 px-2 py-1.5">
              <div
                className="w-9 h-9 rounded-[13px] flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                  border: '1px solid var(--glass-border-strong)',
                }}
              >
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight truncate">Atelier Study</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--ink-muted)' }}>
                  Пространство учёбы
                </div>
              </div>
            </div>

            {/* Nav Items */}
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const badgeCount =
                  item.id === 'anki'
                    ? dueCardsCount
                    : item.id === 'tracker'
                      ? openTasksCount
                      : 0;

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`nav-${item.id}`}
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-medium transition-all duration-200 cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--glass-surface-strong)',
                            color: 'var(--ink-primary)',
                            border: '1px solid var(--glass-border-strong)',
                            boxShadow: 'var(--glass-specular), 0 6px 18px -6px rgba(0,0,0,0.08)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--ink-secondary)',
                            border: '1px solid transparent',
                          }
                    }
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0 transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                          color: active ? 'var(--accent-primary)' : 'var(--ink-secondary)',
                        }}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className="tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: active
                            ? 'var(--accent-primary)'
                            : 'var(--glass-surface-subtle)',
                          color: active ? 'var(--accent-primary-ink)' : 'var(--ink-secondary)',
                        }}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Controls: Theme Switcher + Settings */}
          <div className="space-y-2 pt-3 border-t" style={{ borderColor: 'var(--glass-border)' }}>
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-[14px] text-xs font-medium glass-interactive transition-all cursor-pointer"
              style={{
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px solid var(--glass-border)',
                color: 'var(--ink-primary)',
              }}
            >
              <span className="flex items-center gap-2">
                {state.settings.theme === 'light' ? (
                  <Sun className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                ) : (
                  <Moon className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                )}
                <span>{state.settings.theme === 'light' ? 'Бежевое стекло' : 'Серое стекло'}</span>
              </span>
              <span
                className="text-[10px] px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--glass-surface-strong)',
                  color: 'var(--ink-muted)',
                }}
              >
                {state.settings.theme === 'light' ? 'Светлая' : 'Тёмная'}
              </span>
            </button>

            <button
              type="button"
              data-testid="open-settings"
              onClick={() => setSettingsOpen(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[14px] text-xs font-medium transition-colors hover:opacity-90 cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <Settings className="w-4 h-4" />
              <span>Настройки и данные</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Surface */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div
            ref={contentRef}
            className={`flex-1 min-h-0 ${
              isBoardFullBleed ? 'overflow-hidden' : 'overflow-y-auto pr-1'
            }`}
          >
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'calendar' && <CalendarView />}
            {activeTab === 'focus' && <FocusView />}
            {activeTab === 'anki' && <AnkiView />}
            {activeTab === 'tracker' && <TrackerView />}
            {activeTab === 'notes' && <NotesView />}
            {activeTab === 'board' && <BoardView />}
          </div>
        </main>
      </div>

      {/* Settings Modal */}
      <GlassModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Настройки Atelier Study"
        subtitle="Темы Liquid Glass, таймер и управление учебными данными"
      >
        <div className="space-y-5">
          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: 'var(--ink-secondary)' }}>
              Оформление интерфейса
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'light' })}
                className="p-3 rounded-[16px] text-left transition-all cursor-pointer"
                style={{
                  backgroundColor:
                    state.settings.theme === 'light'
                      ? 'var(--accent-soft)'
                      : 'var(--glass-surface-subtle)',
                  border: `1px solid ${
                    state.settings.theme === 'light'
                      ? 'var(--accent-primary)'
                      : 'var(--glass-border)'
                  }`,
                }}
              >
                <div className="text-sm font-medium">Бежевый Liquid Glass</div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                  Мягкая светлая палитра
                </div>
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'dark' })}
                className="p-3 rounded-[16px] text-left transition-all cursor-pointer"
                style={{
                  backgroundColor:
                    state.settings.theme === 'dark'
                      ? 'var(--accent-soft)'
                      : 'var(--glass-surface-subtle)',
                  border: `1px solid ${
                    state.settings.theme === 'dark'
                      ? 'var(--accent-primary)'
                      : 'var(--glass-border)'
                  }`,
                }}
              >
                <div className="text-sm font-medium">Серый Liquid Glass</div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                  Спокойная тёмная палитра
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Фокус (мин)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={state.settings.pomodoroMinutes}
                onChange={(e) =>
                  updateSettings({ pomodoroMinutes: Math.max(5, Number(e.target.value) || 25) })
                }
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Короткий перерыв
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={state.settings.shortBreakMinutes}
                onChange={(e) =>
                  updateSettings({ shortBreakMinutes: Math.max(1, Number(e.target.value) || 5) })
                }
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Длинный перерыв
              </label>
              <input
                type="number"
                min={5}
                max={60}
                value={state.settings.longBreakMinutes}
                onChange={(e) =>
                  updateSettings({ longBreakMinutes: Math.max(5, Number(e.target.value) || 15) })
                }
                className="glass-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div
            className="p-3.5 rounded-[16px] flex items-center justify-between gap-4"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              border: '1px solid var(--glass-border)',
            }}
          >
            <div>
              <div className="text-sm font-medium">Демо-данные для защиты</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                Восстановить исходные предметы, карточки, конспекты и 3D-доску
              </div>
            </div>
            <GlassButton
              variant="subtle"
              size="sm"
              onClick={() => {
                resetToDemoData();
                setSettingsOpen(false);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить
            </GlassButton>
          </div>

          <div className="text-[11px] flex items-center justify-between pt-1" style={{ color: 'var(--ink-muted)' }}>
            <span>Горячие клавиши: Ctrl+1..7 для переключения вкладок</span>
            <span>{window.electronAPI ? 'Desktop (Electron)' : 'Web Preview'}</span>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
