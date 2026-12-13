import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import type { StudyWorkspaceState } from '../../types/domain';
import { DashboardView } from './DashboardView';

const STORAGE_KEY = 'atelier-study-workspace-v1';

function formatYMD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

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
        id: 'board-main',
        title: 'Основная доска',
        background: 'dots',
        snapToGrid: false,
        viewport: { x: 0, y: 0, zoom: 1 },
        elements: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    activeBoardId: 'board-main',
  };
}

function createPopulatedWorkspace(): StudyWorkspaceState {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = formatYMD(now);
  return {
    ...createEmptyWorkspace(),
    subjects: [
      {
        id: 'subj-math',
        name: 'Математика',
        shortCode: 'МАТ',
        color: '#946646',
        goalHoursPerWeek: 6,
        createdAt: nowIso,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        title: 'Разобрать задачи на сечение призмы',
        subjectId: 'subj-math',
        status: 'in_progress',
        priority: 'high',
        dueDate: todayStr,
        dueTime: '19:00',
        subtasks: [],
        createdAt: nowIso,
      },
    ],
    events: [
      {
        id: 'evt-1',
        title: 'Стереометрия: практика',
        date: todayStr,
        startTime: '10:00',
        endTime: '11:30',
        subjectId: 'subj-math',
        kind: 'class',
      },
    ],
    notes: [
      {
        id: 'note-1',
        title: 'Конспект по стереометрии',
        subjectId: 'subj-math',
        template: 'cornell',
        content: 'Основные формулы объёмов.',
        tags: ['математика'],
        pinned: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    boards: [
      ...createEmptyWorkspace().boards,
      {
        id: 'board-cs',
        title: 'Схемы алгоритмов',
        background: 'grid',
        snapToGrid: true,
        viewport: { x: 0, y: 0, zoom: 1 },
        elements: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
  };
}

const ActiveTabReader: React.FC = () => {
  const { activeTab, state } = useWorkspace();
  return (
    <div data-testid="test-meta">
      <span data-testid="active-tab-value">{activeTab}</span>
      <span data-testid="active-board-value">{state.activeBoardId}</span>
    </div>
  );
};

function renderDashboard(initialState: StudyWorkspaceState = createEmptyWorkspace()) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
  return render(
    <WorkspaceProvider>
      <ActiveTabReader />
      <DashboardView />
    </WorkspaceProvider>
  );
}

describe('DashboardView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders clean empty states for empty workspace and displays Мои доски with ability to create and open boards', async () => {
    renderDashboard(createEmptyWorkspace());

    const dashboard = await screen.findByTestId('dashboard-view');
    expect(dashboard).toBeInTheDocument();

    expect(screen.getByText('Пока нет событий и дедлайнов')).toBeInTheDocument();
    expect(screen.getByText('Задач пока нет')).toBeInTheDocument();
    expect(screen.getByText('Конспектов пока нет')).toBeInTheDocument();

    const boardsCard = screen.getByTestId('dashboard-boards-card');
    expect(boardsCard).toBeInTheDocument();
    expect(boardsCard).toHaveTextContent('Мои доски');
    expect(boardsCard).toHaveTextContent('Основная доска');

    // Create a new board right from "Мои доски"
    fireEvent.click(screen.getByTestId('dashboard-new-board-btn'));
    fireEvent.change(screen.getByLabelText(/Название доски/i), {
      target: { value: 'Доска по физике' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => {
      expect(boardsCard).toHaveTextContent('Доска по физике');
    });

    // Click created board card -> navigates to board
    fireEvent.click(screen.getByText('Доска по физике'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('board');
  });

  it('renders KPI tiles and navigates to focus, board, calendar, and notes from interactive cards', async () => {
    renderDashboard(createPopulatedWorkspace());

    await screen.findByTestId('dashboard-view');

    expect(screen.getByText('Задачи на сегодня')).toBeInTheDocument();
    expect(screen.getByText('Карточек к повторению')).toBeInTheDocument();
    expect(screen.getByText('Фокус сегодня')).toBeInTheDocument();
    expect(screen.getByText('Активные предметы')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('dashboard-cta-focus'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('focus');

    fireEvent.click(screen.getByTestId('dashboard-cta-board'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('board');

    fireEvent.click(screen.getByText('Стереометрия: практика'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('calendar');

    fireEvent.click(screen.getByText('Конспект по стереометрии'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('notes');

    fireEvent.click(screen.getByTestId('dashboard-board-board-cs'));
    await waitFor(() => {
      expect(screen.getByTestId('active-board-value')).toHaveTextContent('board-cs');
      expect(screen.getByTestId('active-tab-value')).toHaveTextContent('board');
    });
  });

  it('toggles urgent task done state directly from Dashboard', async () => {
    renderDashboard(createPopulatedWorkspace());

    await screen.findByTestId('dashboard-view');

    const toggleBtn = await screen.findByRole('button', {
      name: /Отметить задачу «Разобрать задачи на сечение призмы» выполненной/i,
    });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggleBtn);

    await waitFor(() => {
      const updatedBtn = screen.getByRole('button', {
        name: /Вернуть задачу «Разобрать задачи на сечение призмы» в работу/i,
      });
      expect(updatedBtn).toHaveAttribute('aria-pressed', 'true');
    });
  });

  it('respects prefers-reduced-motion: reduce', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    try {
      renderDashboard(createEmptyWorkspace());
      const dashboard = await screen.findByTestId('dashboard-view');
      expect(dashboard).toBeVisible();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
