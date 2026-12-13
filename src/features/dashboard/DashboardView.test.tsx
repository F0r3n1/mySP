import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import { DashboardView } from './DashboardView';

const ActiveTabReader: React.FC = () => {
  const { activeTab, state } = useWorkspace();
  return (
    <div data-testid="test-meta">
      <span data-testid="active-tab-value">{activeTab}</span>
      <span data-testid="active-board-value">{state.activeBoardId}</span>
    </div>
  );
};

function renderDashboard() {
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

  it('renders editorial header, KPI tiles, events, urgent tasks, and quick access cards', async () => {
    renderDashboard();

    const dashboard = await screen.findByTestId('dashboard-view');
    expect(dashboard).toBeInTheDocument();

    expect(screen.getByText('Задачи на сегодня')).toBeInTheDocument();
    expect(screen.getByText('Карточек к повторению')).toBeInTheDocument();
    expect(screen.getByText('Фокус сегодня')).toBeInTheDocument();
    expect(screen.getByText('Активные предметы')).toBeInTheDocument();

    expect(screen.getByText('Ближайшие события')).toBeInTheDocument();
    expect(screen.getByText('Срочные задачи')).toBeInTheDocument();
    expect(screen.getByText('Быстрый доступ к доскам и конспектам')).toBeInTheDocument();
  });

  it('navigates to focus, board, calendar, and notes from interactive cards', async () => {
    renderDashboard();

    await screen.findByTestId('dashboard-view');

    fireEvent.click(screen.getByTestId('dashboard-cta-focus'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('focus');

    fireEvent.click(screen.getByTestId('dashboard-cta-board'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('board');

    // Click upcoming event -> jumps to calendar
    fireEvent.click(screen.getByText('Стереометрия: практика'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('calendar');

    // Click pinned note -> jumps to notes
    fireEvent.click(screen.getByText('Сложность алгоритмов — шпаргалка'));
    expect(screen.getByTestId('active-tab-value')).toHaveTextContent('notes');

    // Click second board card ("Схемы алгоритмов" -> board-cs)
    fireEvent.click(screen.getByText('Схемы алгоритмов'));
    await waitFor(() => {
      expect(screen.getByTestId('active-board-value')).toHaveTextContent('board-cs');
      expect(screen.getByTestId('active-tab-value')).toHaveTextContent('board');
    });
  });

  it('toggles urgent task done state directly from Dashboard', async () => {
    renderDashboard();

    await screen.findByTestId('dashboard-view');

    const toggleBtn = screen.getByRole('button', {
      name: /Отметить задачу «Разобрать задачи на сечение призмы и пирамиды» выполненной/i,
    });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggleBtn);

    await waitFor(() => {
      const updatedBtn = screen.getByRole('button', {
        name: /Вернуть задачу «Разобрать задачи на сечение призмы и пирамиды» в работу/i,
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
      renderDashboard();
      const dashboard = await screen.findByTestId('dashboard-view');
      expect(dashboard).toBeVisible();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
