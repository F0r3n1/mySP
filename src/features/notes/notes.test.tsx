import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import type { StudyWorkspaceState } from '../../types/domain';
import { NotesView } from './NotesView';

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

const BoardBridgeProbe: React.FC = () => {
  const { activeTab, state } = useWorkspace();
  const activeBoard = state.boards.find((b) => b.id === state.activeBoardId);
  return (
    <div>
      <span data-testid="probe-active-tab">{activeTab}</span>
      <span data-testid="probe-board-elements">{activeBoard?.elements.length ?? 0}</span>
    </div>
  );
};

async function renderWithWorkspace(ui: React.ReactElement) {
  const view = render(<WorkspaceProvider>{ui}</WorkspaceProvider>);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

describe('NotesView', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(createEmptyWorkspace()));
  });

  it('renders empty state with quick template buttons and creates a note', async () => {
    await renderWithWorkspace(<NotesView />);

    expect(screen.getByTestId('notes-view')).toBeInTheDocument();
    expect(screen.getByTestId('notes-sidebar-empty')).toBeInTheDocument();
    expect(screen.getByTestId('notes-empty-pane')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('notes-empty-create-free'));
    expect(screen.getByTestId('notes-title-input')).toBeInTheDocument();
    expect(screen.getByTestId('notes-content-editor')).toBeInTheDocument();
  });

  it('creates notes, filters by search, and renders markdown in preview mode', async () => {
    await renderWithWorkspace(<NotesView />);

    // Create first note
    fireEvent.click(screen.getByTestId('notes-new-btn'));
    fireEvent.click(screen.getByTestId('notes-template-free'));
    fireEvent.change(screen.getByTestId('notes-title-input'), {
      target: { value: 'Алгоритмы поиска' },
    });
    fireEvent.change(screen.getByTestId('notes-content-editor'), {
      target: { value: '# Бинарный поиск\n\nСложность **O(log n)**.' },
    });

    // Create second note
    fireEvent.click(screen.getByTestId('notes-new-btn'));
    fireEvent.click(screen.getByTestId('notes-template-formula'));
    fireEvent.change(screen.getByTestId('notes-title-input'), {
      target: { value: 'Термодинамика формулы' },
    });

    // Search filters to the first created note
    const searchInput = screen.getByTestId('notes-search');
    fireEvent.change(searchInput, { target: { value: 'Алгоритмы' } });
    expect(screen.getByText('Алгоритмы поиска')).toBeInTheDocument();
    expect(screen.queryByText('Термодинамика формулы')).not.toBeInTheDocument();

    // Select filtered note and preview rendered markdown
    fireEvent.click(screen.getByText('Алгоритмы поиска'));
    fireEvent.click(screen.getByTestId('notes-mode-preview'));
    expect(screen.getByText('Бинарный поиск')).toBeInTheDocument();
    expect(screen.getByText('O(log n)')).toBeInTheDocument();
  });

  it('creates a Cornell template note with Cue Column and Summary fields', async () => {
    await renderWithWorkspace(<NotesView />);

    fireEvent.click(screen.getByTestId('notes-new-btn'));
    fireEvent.click(screen.getByTestId('notes-template-cornell'));

    expect(screen.getByTestId('notes-cornell-cue')).toBeInTheDocument();
    expect(screen.getByTestId('notes-content-editor')).toBeInTheDocument();
    expect(screen.getByTestId('notes-cornell-summary')).toBeInTheDocument();
  });

  it('sends created note to the study board via sendNoteToBoard', async () => {
    await renderWithWorkspace(
      <>
        <NotesView />
        <BoardBridgeProbe />
      </>
    );

    // Create a note from empty state first
    fireEvent.click(screen.getByTestId('notes-empty-create-free'));
    const beforeCount = Number(screen.getByTestId('probe-board-elements').textContent);

    fireEvent.click(screen.getByTestId('notes-send-to-board'));

    expect(screen.getByTestId('probe-active-tab')).toHaveTextContent('board');
    expect(Number(screen.getByTestId('probe-board-elements').textContent)).toBe(beforeCount + 1);
  });
});
