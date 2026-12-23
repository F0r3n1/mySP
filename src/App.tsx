import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  BookOpen,
  Calendar as CalendarIcon,
  CheckSquare,
  Download,
  FileText,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Moon,
  PenTool,
  Settings,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Upload,
} from 'lucide-react';
import { GlassButton, GlassModal, usePointerSpecular } from './components/GlassUI';
import { LiquidGlassDefs } from './components/LiquidGlassDefs';
import { useWorkspace, useWorkspaceSaveMeta } from './context/WorkspaceContext';
import { AnkiView } from './features/anki';
import { BoardView } from './features/board';
import { CalendarView } from './features/calendar';
import { DashboardView } from './features/dashboard';
import { FocusView } from './features/focus';
import { NotesView } from './features/notes';
import { TrackerView } from './features/tracker';
import type { StudyWorkspaceState, TabId } from './types/domain';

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

function isValidWorkspaceBackup(value: unknown): value is StudyWorkspaceState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StudyWorkspaceState>;
  return (
    candidate.version === 1 &&
    typeof candidate.settings === 'object' &&
    candidate.settings !== null &&
    Array.isArray(candidate.boards)
  );
}

function formatSavedTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

const AmbientBackgroundOrbs: React.FC = () => (
  <div className="liquid-ambient-layer" aria-hidden="true">
    <div className="liquid-orb liquid-orb-1" />
    <div className="liquid-orb liquid-orb-2" />
    <div className="liquid-orb liquid-orb-3" />
    <div className="liquid-orb liquid-orb-4" />
    <div className="liquid-caustic-ribbon" />
    <div className="liquid-caustic-ring liquid-caustic-ring-1" />
    <div className="liquid-caustic-ring liquid-caustic-ring-2" />
  </div>
);

const AutoSaveBadge: React.FC = () => {
  const { saveStatus, lastSavedAt } = useWorkspaceSaveMeta();
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full"
      style={{
        backgroundColor:
          saveStatus === 'saving'
            ? 'var(--semantic-warning-soft)'
            : 'var(--semantic-success-soft)',
        color:
          saveStatus === 'saving'
            ? 'var(--semantic-warning)'
            : 'var(--semantic-success)',
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{
          backgroundColor:
            saveStatus === 'saving'
              ? 'var(--semantic-warning)'
              : 'var(--semantic-success)',
        }}
      />
      {saveStatus === 'saving'
        ? 'Сохранение…'
        : lastSavedAt
          ? `Автосохранение · ${formatSavedTime(lastSavedAt)}`
          : 'Автосохранение активно'}
    </span>
  );
};

export default function App() {
  const {
    state,
    isReady,
    activeTab,
    setActiveTab,
    toggleTheme,
    updateSettings,
    clearAllData,
    loadDemoData,
    importWorkspaceData,
  } = useWorkspace();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userDataPath, setUserDataPath] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navPillRef = useRef<HTMLDivElement>(null);
  const navItemRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const prevPillYRef = useRef<number | null>(null);
  const sidebarAnimatedRef = useRef(false);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [pillReady, setPillReady] = useState(false);
  const { onPointerMove: handleSidebarSpecular } = usePointerSpecular(true);

  const dueCardsCount = useMemo(() => {
    const now = Date.now();
    return state.cards.filter((c) => new Date(c.dueAt).getTime() <= now).length;
  }, [state.cards]);

  const openTasksCount = useMemo(
    () => state.tasks.filter((t) => t.status !== 'done').length,
    [state.tasks]
  );

  // Measure and animate the iPhone-style hopping liquid glass pill behind the active sidebar item
  useLayoutEffect(() => {
    if (!isReady) return;
    const syncPill = (animate: boolean) => {
      const btn = navItemRefs.current[activeTab];
      const pill = navPillRef.current;
      if (!btn || !pill) return;

      const targetY = btn.offsetTop;
      const targetHeight = btn.offsetHeight;
      if (targetHeight <= 0) {
        setPillReady(false);
        return;
      }

      setPillReady(true);
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!animate || prevPillYRef.current === null || prefersReduced) {
        gsap.set(pill, { y: targetY, height: targetHeight, scaleX: 1, scaleY: 1, opacity: 1 });
        prevPillYRef.current = targetY;
        return;
      }

      const prevY = prevPillYRef.current;
      prevPillYRef.current = targetY;
      if (Math.abs(prevY - targetY) < 1) {
        gsap.set(pill, { y: targetY, height: targetHeight, opacity: 1 });
        return;
      }

      gsap.killTweensOf(pill);
      gsap.set(pill, { willChange: 'transform, height' });
      gsap
        .timeline({
          onComplete: () => {
            gsap.set(pill, { clearProps: 'willChange' });
          },
        })
        .to(pill, {
          y: targetY,
          height: targetHeight,
          duration: 0.46,
          ease: 'back.out(1.6)',
          opacity: 1,
        })
        .fromTo(
          pill,
          { scaleX: 0.94, scaleY: 1.12 },
          { scaleX: 1, scaleY: 1, duration: 0.48, ease: 'elastic.out(1, 0.62)' },
          0
        );

      const iconEl = btn.querySelector('[data-nav-icon]');
      if (iconEl) {
        gsap.fromTo(
          iconEl,
          { scale: 0.84 },
          { scale: 1, duration: 0.42, ease: 'back.out(2.2)', clearProps: 'transform' }
        );
      }
    };

    syncPill(true);
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncPill(false));
    observer.observe(navEl);
    return () => observer.disconnect();
  }, [activeTab, isReady, dueCardsCount, openTasksCount]);

  // Sidebar stagger entrance on initial ready state
  useEffect(() => {
    if (!isReady || sidebarAnimatedRef.current) return;
    sidebarAnimatedRef.current = true;
    const asideEl = sidebarRef.current;
    if (!asideEl) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const items = asideEl.querySelectorAll('[data-sidebar-stagger]');
    if (items.length === 0) return;
    gsap.fromTo(
      items,
      { opacity: 0, x: -12 },
      {
        opacity: 1,
        x: 0,
        duration: 0.28,
        stagger: 0.025,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      }
    );
  }, [isReady]);

  // Subtle spatial tab transition respecting prefers-reduced-motion
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    gsap.fromTo(
      el,
      { opacity: 0.15, y: 14, scale: 0.986, willChange: 'transform, opacity' },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.34,
        ease: 'power3.out',
        clearProps: 'transform,opacity,willChange',
      }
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

  // Fetch Desktop userData path when Settings opens
  useEffect(() => {
    if (!settingsOpen) {
      setConfirmClear(false);
      setBackupNotice(null);
      return;
    }
    let cancelled = false;
    window.electronAPI?.getUserDataPath?.().then((path) => {
      if (!cancelled && path) setUserDataPath(path);
    });
    return () => {
      cancelled = true;
    };
  }, [settingsOpen]);

  const handleExportBackup = () => {
    try {
      const json = JSON.stringify(state, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `atelier-study-backup-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setBackupNotice({ kind: 'success', text: 'Резервная копия (.json) сохранена' });
    } catch {
      setBackupNotice({ kind: 'error', text: 'Не удалось создать резервную копию' });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      if (!isValidWorkspaceBackup(parsed)) {
        setBackupNotice({
          kind: 'error',
          text: 'Неверный формат файла: выберите корректный .json бэкап Atelier Study',
        });
        return;
      }
      importWorkspaceData(parsed);
      setConfirmClear(false);
      setBackupNotice({ kind: 'success', text: 'Данные успешно восстановлены из копии' });
    } catch {
      setBackupNotice({
        kind: 'error',
        text: 'Ошибка чтения JSON-файла резервной копии',
      });
    }
  };

  if (!isReady) {
    return (
      <div className="liquid-backdrop h-full w-full flex items-center justify-center">
        <LiquidGlassDefs />
        <AmbientBackgroundOrbs />
        <div
          className="relative z-10 glass-panel-elevated glass-refract px-8 py-6 text-sm"
          style={{ color: 'var(--ink-secondary)' }}
        >
          Загрузка рабочего пространства…
        </div>
      </div>
    );
  }

  const isBoardFullBleed = activeTab === 'board';
  const themeLabel = state.settings.theme === 'light' ? 'Светлая тема' : 'Тёмная тема';

  return (
    <div className="liquid-backdrop h-full w-full flex flex-col overflow-hidden select-none">
      <LiquidGlassDefs />
      <AmbientBackgroundOrbs />

      {/* Subtle Desktop Drag Header */}
      <header className="relative z-10 app-drag-region h-9 shrink-0 flex items-center justify-between px-4 pr-36">
        <div
          className="glass-panel-subtle glass-specular-rim inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full"
          style={{ color: 'var(--ink-secondary)' }}
        >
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
            className="hidden sm:inline-flex glass-panel-subtle glass-specular-rim text-[11px] px-2.5 py-0.5 rounded-full"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {themeLabel}
          </span>
        </div>
      </header>

      {/* Main Desktop Shell */}
      <div className="relative z-10 flex-1 min-h-0 flex gap-3 px-3 pb-3">
        {/* Left Liquid Glass Navigation Rail */}
        <aside
          ref={sidebarRef}
          aria-label="Основная навигация"
          onPointerMove={handleSidebarSpecular}
          className="glass-panel-elevated glass-refract-dock glass-specular-track w-[250px] shrink-0 flex flex-col justify-between p-3.5"
        >
          <div className="space-y-4">
            {/* Brand Card */}
            <div data-sidebar-stagger className="flex items-center gap-3 px-2 py-1.5">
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

            {/* Nav Items with Sliding Liquid Glass Pill */}
            <nav ref={navRef} className="relative space-y-1">
              <div
                ref={navPillRef}
                aria-hidden="true"
                className="glass-nav-pill"
                style={{
                  opacity: pillReady ? 1 : 0,
                }}
              />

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
                    ref={(el) => {
                      navItemRefs.current[item.id] = el;
                    }}
                    data-sidebar-stagger
                    type="button"
                    data-testid={`nav-${item.id}`}
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className="glass-nav-item w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-medium cursor-pointer"
                    style={
                      active && !pillReady
                        ? {
                            backgroundColor: 'var(--glass-surface-strong)',
                            color: 'var(--ink-primary)',
                            border: '1px solid var(--glass-border-strong)',
                            boxShadow: 'var(--glass-specular), 0 6px 18px -6px rgba(0,0,0,0.08)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                            border: '1px solid transparent',
                          }
                    }
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        data-nav-icon
                        className="w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0 transition-all duration-200"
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
                        className="tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-full transition-colors"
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
          <div
            data-sidebar-stagger
            className="space-y-2 pt-3 border-t"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={toggleTheme}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-[14px] text-xs font-medium glass-interactive cursor-pointer"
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
                <span>{themeLabel}</span>
              </span>
              <span
                aria-hidden="true"
                className="w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors duration-200"
                style={{
                  backgroundColor: 'var(--glass-surface-strong)',
                  border: '1px solid var(--glass-border-strong)',
                }}
              >
                <span
                  className="w-3 h-3 rounded-full transition-transform duration-200"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    transform:
                      state.settings.theme === 'dark' ? 'translateX(14px)' : 'translateX(0px)',
                  }}
                />
              </span>
            </button>

            <button
              type="button"
              data-testid="open-settings"
              onClick={() => setSettingsOpen(true)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[14px] text-xs font-medium glass-btn-ghost cursor-pointer"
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
        subtitle="Оформление, таймер фокуса и хранение учебных данных"
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          {/* Theme Selection */}
          <div>
            <label className="block text-xs font-medium mb-2" style={{ color: 'var(--ink-secondary)' }}>
              Оформление интерфейса
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'light' })}
                className="p-3 rounded-[16px] text-left glass-interactive cursor-pointer flex items-center gap-3"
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
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full shrink-0 border"
                  style={{
                    background: 'linear-gradient(135deg, #faf5ed 0%, #dfc9ae 100%)',
                    borderColor: 'rgba(132, 106, 78, 0.35)',
                  }}
                />
                <div>
                  <div className="text-sm font-medium">Светлая тема</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                    Светлая · тёплый бежевый
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ theme: 'dark' })}
                className="p-3 rounded-[16px] text-left glass-interactive cursor-pointer flex items-center gap-3"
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
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full shrink-0 border"
                  style={{
                    background: 'linear-gradient(135deg, #2b2e35 0%, #141518 100%)',
                    borderColor: 'rgba(255, 255, 255, 0.25)',
                  }}
                />
                <div>
                  <div className="text-sm font-medium">Тёмная тема</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                    Тёмная · графитовый серый
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Focus Timer Durations */}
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

          {/* User Data Storage Transparency & Backup */}
          <div className="glass-panel-subtle p-4 rounded-[18px] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Хранение и резервная копия</h3>
              {settingsOpen && <AutoSaveBadge />}
            </div>

            {/* Storage Path (Electron) or Browser Storage Note */}
            {window.electronAPI ? (
              <div
                className="p-2.5 rounded-[12px] flex items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--glass-input)',
                  border: '1px solid var(--glass-border)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                    Локальная папка данных (atelier-workspace.json и файлы доски):
                  </div>
                  <div
                    data-testid="settings-storage-path"
                    className="font-mono-code text-[11px] mt-0.5 break-all select-text"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    {userDataPath || 'Определяется…'}
                  </div>
                </div>
                {window.electronAPI.openUserDataFolder && (
                  <GlassButton
                    type="button"
                    variant="subtle"
                    size="sm"
                    data-testid="settings-open-folder"
                    onClick={() => window.electronAPI?.openUserDataFolder?.()}
                    className="shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Открыть папку
                  </GlassButton>
                )}
              </div>
            ) : (
              <div className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                Данные автоматически сохраняются локально в браузере (localStorage и IndexedDB).
                Скачайте резервную копию .json для переноса или сохранения архива.
              </div>
            )}

            {/* Backup & Data Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                data-testid="settings-export-json"
                onClick={handleExportBackup}
              >
                <Download className="w-3.5 h-3.5" />
                Скачать копию (.json)
              </GlassButton>

              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                data-testid="settings-import-json"
                onClick={() => backupInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" />
                Восстановить из (.json)
              </GlassButton>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
                data-testid="settings-import-input"
              />

              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                data-testid="settings-load-demo"
                onClick={() => {
                  loadDemoData();
                  setConfirmClear(false);
                  setBackupNotice({
                    kind: 'success',
                    text: 'Демонстрационные данные загружены',
                  });
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Загрузить демо-данные
              </GlassButton>

              {!confirmClear && (
                <GlassButton
                  type="button"
                  variant="danger"
                  size="sm"
                  data-testid="settings-clear-all"
                  onClick={() => setConfirmClear(true)}
                  className="ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Очистить всё
                </GlassButton>
              )}
            </div>

            {confirmClear && (
              <div
                className="p-2.5 rounded-[12px] flex flex-wrap items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--semantic-danger-soft)',
                  border: '1px solid var(--semantic-danger)',
                }}
              >
                <span className="text-xs font-medium" style={{ color: 'var(--semantic-danger)' }}>
                  Удалить все предметы, задачи, карточки, конспекты и доски?
                </span>
                <div className="flex items-center gap-2">
                  <GlassButton
                    type="button"
                    variant="subtle"
                    size="sm"
                    onClick={() => setConfirmClear(false)}
                  >
                    Отмена
                  </GlassButton>
                  <GlassButton
                    type="button"
                    variant="danger"
                    size="sm"
                    data-testid="settings-confirm-clear"
                    onClick={() => {
                      clearAllData();
                      setConfirmClear(false);
                      setBackupNotice({
                        kind: 'success',
                        text: 'Все данные очищены. Стартовое пространство пустое',
                      });
                    }}
                  >
                    Да, очистить всё
                  </GlassButton>
                </div>
              </div>
            )}

            {backupNotice && (
              <div
                className="text-xs px-3 py-2 rounded-[10px]"
                style={{
                  backgroundColor:
                    backupNotice.kind === 'error'
                      ? 'var(--semantic-danger-soft)'
                      : 'var(--semantic-success-soft)',
                  color:
                    backupNotice.kind === 'error'
                      ? 'var(--semantic-danger)'
                      : 'var(--semantic-success)',
                }}
              >
                {backupNotice.text}
              </div>
            )}
          </div>

          <div
            className="text-[11px] flex items-center justify-between pt-1"
            style={{ color: 'var(--ink-muted)' }}
          >
            <span>Горячие клавиши: Ctrl+1..7 для переключения вкладок</span>
            <span>{window.electronAPI ? 'Desktop (Electron)' : 'Web Preview'}</span>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
