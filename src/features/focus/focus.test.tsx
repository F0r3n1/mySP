import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import type { FocusSession, StudyWorkspaceState } from '../../types/domain';
import { AmbientAudioEngine } from './ambientAudio';
import { FocusView } from './FocusView';
import {
  buildSevenDayFocusSeries,
  formatTimerSeconds,
  getFocusSummary,
} from './focusUtils';

const STORAGE_KEY = 'atelier-study-workspace-v1';

function createEmptyWorkspace(): StudyWorkspaceState {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    settings: {
      theme: 'light',
      pomodoroMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      soundEnabled: true,
      ambientTrack: 'none',
      ambientVolume: 0.35,
    },
    subjects: [],
    tasks: [],
    events: [],
    focusSessions: [],
    decks: [],
    cards: [],
    notes: [],
    boards: [
      {
        id: 'board-1',
        title: 'Основная доска',
        background: 'grid',
        snapToGrid: false,
        viewport: { x: 80, y: 60, zoom: 1 },
        elements: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    activeBoardId: 'board-1',
  };
}

const FocusSessionProbe: React.FC = () => {
  const { state } = useWorkspace();
  return <div data-testid="probe-sessions-count">{state.focusSessions.length}</div>;
};

async function renderWithWorkspace(ui: React.ReactElement) {
  const view = render(<WorkspaceProvider>{ui}</WorkspaceProvider>);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

describe('focusUtils & AmbientAudioEngine', () => {
  it('formats timer seconds accurately', () => {
    expect(formatTimerSeconds(0)).toBe('00:00');
    expect(formatTimerSeconds(65)).toBe('01:05');
    expect(formatTimerSeconds(1500)).toBe('25:00');
    expect(formatTimerSeconds(3661)).toBe('1:01:01');
    expect(formatTimerSeconds(-10)).toBe('00:00');
  });

  it('aggregates today summary and 7-day series ignoring break sessions', () => {
    const now = new Date(2026, 11, 13, 14, 0, 0);
    const yesterday = new Date(2026, 11, 12, 11, 0, 0);
    const sessions: FocusSession[] = [
      {
        id: '1',
        mode: 'pomodoro',
        durationMinutes: 25,
        startedAt: now.toISOString(),
        completedAt: now.toISOString(),
      },
      {
        id: '2',
        mode: 'deep',
        durationMinutes: 40,
        startedAt: yesterday.toISOString(),
        completedAt: yesterday.toISOString(),
      },
      {
        id: '3',
        mode: 'short_break',
        durationMinutes: 5,
        startedAt: now.toISOString(),
        completedAt: now.toISOString(),
      },
    ];

    const summary = getFocusSummary(sessions, now);
    expect(summary.todayMinutes).toBe(25);
    expect(summary.todaySessionsCount).toBe(1);
    expect(summary.totalMinutes).toBe(65);
    expect(summary.totalSessionsCount).toBe(2);

    const series = buildSevenDayFocusSeries(sessions, now);
    expect(series).toHaveLength(7);
    expect(series[6].isToday).toBe(true);
    expect(series[6].minutes).toBe(25);
    expect(series[5].minutes).toBe(40);
  });

  it('gracefully handles missing AudioContext in JSDOM', () => {
    const engine = new AmbientAudioEngine();
    expect(() => {
      engine.setTrack('rain', 0.4);
      engine.setTrack('brown', 0.5);
      engine.setTrack('lofi', 0.25);
      engine.setVolume(0.7);
      engine.playCompletionChime(0.6);
      engine.stop();
      engine.dispose();
    }).not.toThrow();
  });
});

describe('FocusView', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(createEmptyWorkspace()));
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.electronAPI;
  });

  it('renders clean empty state when no subjects or focus sessions exist', async () => {
    await renderWithWorkspace(<FocusView />);

    expect(screen.getByTestId('focus-view')).toBeInTheDocument();
    expect(screen.getByTestId('focus-today-minutes')).toHaveTextContent('0 мин');
    expect(screen.getByTestId('focus-total-sessions')).toHaveTextContent('0');
    expect(screen.getByTestId('focus-empty-log')).toBeInTheDocument();
    expect(screen.getByText('Журнал сессий пока пуст')).toBeInTheDocument();
  });

  it('switches modes and formats countdown vs deep stopwatch', async () => {
    await renderWithWorkspace(<FocusView />);

    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('25:00');

    fireEvent.click(screen.getByTestId('focus-mode-deep'));
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('00:00');

    fireEvent.click(screen.getByTestId('focus-mode-pomodoro'));
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('25:00');
  });

  it('starts, activates ring breathing, pauses, counts down, and resets the timer', async () => {
    await renderWithWorkspace(<FocusView />);

    const ring = screen.getByTestId('focus-ring-container');
    expect(ring).toHaveAttribute('data-running', 'false');

    fireEvent.click(screen.getByTestId('focus-start-pause'));
    expect(ring).toHaveAttribute('data-running', 'true');
    expect(ring).toHaveClass('focus-ring-breathing');

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('24:55');

    // Pause keeps remaining time and stops ring breathing
    fireEvent.click(screen.getByTestId('focus-start-pause'));
    expect(ring).toHaveAttribute('data-running', 'false');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('24:55');

    // Reset restores full duration
    fireEvent.click(screen.getByTestId('focus-reset'));
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('25:00');
  });

  it('logs a focus session from empty state and notifies desktop bridge on completion', async () => {
    const notifyMock = vi.fn().mockResolvedValue(undefined);
    window.electronAPI = {
      isDesktop: true,
      platform: 'win32',
      loadWorkspace: vi.fn().mockResolvedValue(createEmptyWorkspace()),
      saveWorkspace: vi.fn().mockResolvedValue(undefined),
      saveAsset: vi.fn().mockResolvedValue(undefined),
      loadAsset: vi.fn().mockResolvedValue(null),
      deleteAsset: vi.fn().mockResolvedValue(undefined),
      openImportDialog: vi.fn().mockResolvedValue([]),
      savePngDialog: vi.fn().mockResolvedValue(false),
      setThemeOverlay: vi.fn().mockResolvedValue(undefined),
      notify: notifyMock,
    };

    await renderWithWorkspace(
      <>
        <FocusView />
        <FocusSessionProbe />
      </>
    );

    expect(screen.getByTestId('probe-sessions-count')).toHaveTextContent('0');
    expect(screen.getByTestId('focus-today-minutes')).toHaveTextContent('0 мин');

    fireEvent.change(screen.getByTestId('focus-note-input'), {
      target: { value: 'Решение задач по стереометрии' },
    });

    // Complete 25-minute pomodoro naturally
    fireEvent.click(screen.getByTestId('focus-start-pause'));
    act(() => {
      vi.advanceTimersByTime(25 * 60 * 1000);
    });

    expect(screen.getByTestId('probe-sessions-count')).toHaveTextContent('1');
    expect(notifyMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('focus-today-minutes')).toHaveTextContent('25 мин');
    expect(screen.queryByTestId('focus-empty-log')).not.toBeInTheDocument();

    // Switch to deep mode, run 2 minutes, and log early
    fireEvent.click(screen.getByTestId('focus-mode-deep'));
    fireEvent.click(screen.getByTestId('focus-start-pause'));
    act(() => {
      vi.advanceTimersByTime(120 * 1000);
    });
    expect(screen.getByTestId('focus-timer-display')).toHaveTextContent('02:00');

    fireEvent.click(screen.getByTestId('focus-complete-early'));
    expect(screen.getByTestId('probe-sessions-count')).toHaveTextContent('2');
    expect(screen.getByTestId('focus-today-minutes')).toHaveTextContent('27 мин');
  });
});
